import { GoogleGenAI, Type } from '@google/genai';
import type {
  AgentBriefing,
  DailyScheduleConfig,
  DealRecommendation,
  FlightAlert,
  FlightOffer,
  WatchedRoute,
} from '../src/types/flight.ts';

const AGENT_MODEL = 'gemini-4-hydrogen';

function getGeminiClient(): GoogleGenAI | null {
  const apiKey = process.env.GEMINI_API_KEY?.trim();
  if (!apiKey) {
    return null;
  }
  return new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });
}

export interface OfferAnalysisResult {
  briefing: AgentBriefing;
  assessmentsByOfferId: Record<string, { recommendation: DealRecommendation; valueNote: string }>;
}

export async function analyzeScanOffersWithGemini(params: {
  scanId: string;
  offers: FlightOffer[];
  routes: WatchedRoute[];
}): Promise<OfferAnalysisResult | null> {
  const ai = getGeminiClient();
  if (!ai || params.offers.length === 0) {
    return null;
  }

  const compactOffers = params.offers.slice(0, 24).map((o) => ({
    id: o.id,
    route: `DUB -> ${o.destinationCode} (${o.destinationCity})`,
    tripType: o.tripType,
    departureDate: o.departureDate,
    returnDate: o.returnDate ?? null,
    priceTotalEur: o.priceTotal,
    targetMaxEur: o.targetMaxEur,
    belowThreshold: o.belowThreshold,
    carrier: o.primaryCarrier,
    outboundStops: o.outboundStops,
    outboundDuration: o.outboundDuration,
    bookableSeats: o.bookableSeats ?? null,
  }));

  const response = await ai.models.generateContent({
    model: AGENT_MODEL,
    contents: `Analyze these freshly scanned 1-adult flight offers departing Dublin Airport (DUB) via the Amadeus Self-Service API:\n${JSON.stringify(compactOffers, null, 2)}`,
    config: {
      systemInstruction:
        'You are the DUB Farewatch Flight Scanner AI Agent specializing in 1-adult departures from Dublin Airport (DUB), Ireland. Evaluate each flight offer concisely based strictly on the provided prices, target thresholds, direct vs connecting routing, and travel durations. Never invent fares or airlines not present in the input. Keep headline under 14 words, briefing to 2 concise factual sentences, and each valueNote under 12 words.',
      responseMimeType: 'application/json',
      responseSchema: {
        type: Type.OBJECT,
        properties: {
          headline: {
            type: Type.STRING,
            description: 'Concise 1-sentence executive summary of today’s Dublin flight scan.',
          },
          briefing: {
            type: Type.STRING,
            description: '2-3 practical sentences identifying the strongest deals and any trade-offs.',
          },
          topPickOfferId: {
            type: Type.STRING,
            description: 'ID of the single best value offer from the provided list.',
          },
          assessments: {
            type: Type.ARRAY,
            items: {
              type: Type.OBJECT,
              properties: {
                offerId: { type: Type.STRING },
                recommendation: {
                  type: Type.STRING,
                  description: 'Must be one of: Book Now, Watch, Skip',
                },
                valueNote: {
                  type: Type.STRING,
                  description: 'Short factual deal assessment under 12 words.',
                },
              },
              required: ['offerId', 'recommendation', 'valueNote'],
            },
          },
        },
        required: ['headline', 'briefing', 'assessments'],
      },
    },
  });

  const rawText = (response.text ?? '').trim();
  if (!rawText) {
    return null;
  }

  const parsed = JSON.parse(rawText) as {
    headline?: string;
    briefing?: string;
    topPickOfferId?: string;
    assessments?: Array<{ offerId: string; recommendation: string; valueNote: string }>;
  };

  const assessmentsByOfferId: Record<string, { recommendation: DealRecommendation; valueNote: string }> = {};
  for (const item of parsed.assessments ?? []) {
    const rec: DealRecommendation =
      item.recommendation === 'Book Now' || item.recommendation === 'Watch' || item.recommendation === 'Skip'
        ? item.recommendation
        : 'Watch';
    assessmentsByOfferId[item.offerId] = {
      recommendation: rec,
      valueNote: item.valueNote || 'Evaluated against DUB target fare.',
    };
  }

  return {
    briefing: {
      scanId: params.scanId,
      generatedAt: new Date().toISOString(),
      headline: parsed.headline || 'Dublin departure scan completed.',
      briefing: parsed.briefing || 'Reviewed available 1-adult fares departing Dublin Airport.',
      topPickOfferId: parsed.topPickOfferId,
      model: AGENT_MODEL,
    },
    assessmentsByOfferId,
  };
}

export interface ParsedAgentAction {
  reply: string;
  routesToAdd: Array<{
    destinationCode: string;
    destinationCity: string;
    country: string;
    maxPriceEur: number;
    tripType: 'round-trip' | 'one-way';
    daysAhead: number;
    tripLengthDays: number;
    nonStopOnly: boolean;
  }>;
  scheduleUpdate?: {
    enabled?: boolean;
    hour?: number;
    minute?: number;
  };
}

export async function runFlightAgentCommand(params: {
  instruction: string;
  routes: WatchedRoute[];
  offers: FlightOffer[];
  alerts: FlightAlert[];
  schedule: DailyScheduleConfig;
}): Promise<ParsedAgentAction> {
  const ai = getGeminiClient();
  if (!ai) {
    throw new Error('GEMINI_API_KEY is not configured on the server.');
  }

  const contextSnapshot = {
    origin: 'DUB (Dublin Airport, Ireland)',
    passengers: '1 Adult (locked)',
    dailySchedule: {
      enabled: params.schedule.enabled,
      time: `${String(params.schedule.hour).padStart(2, '0')}:${String(params.schedule.minute).padStart(2, '0')}`,
      timezone: params.schedule.timezone,
    },
    watchedRoutes: params.routes.map((r) => ({
      destinationCode: r.destinationCode,
      destinationCity: r.destinationCity,
      maxPriceEur: r.maxPriceEur,
      tripType: r.tripType,
      daysAhead: r.daysAhead,
      tripLengthDays: r.tripLengthDays,
      nonStopOnly: r.nonStopOnly,
      active: r.active,
    })),
    latestOffers: params.offers.slice(0, 15).map((o) => ({
      destinationCode: o.destinationCode,
      destinationCity: o.destinationCity,
      departureDate: o.departureDate,
      returnDate: o.returnDate ?? null,
      priceTotalEur: o.priceTotal,
      targetMaxEur: o.targetMaxEur,
      belowThreshold: o.belowThreshold,
      carrier: o.primaryCarrier,
      stops: o.outboundStops,
      duration: o.outboundDuration,
    })),
    unreadAlertsCount: params.alerts.filter((a) => !a.read).length,
  };

  const response = await ai.models.generateContent({
    model: AGENT_MODEL,
    contents: `Current DUB Farewatch state:\n${JSON.stringify(contextSnapshot, null, 2)}\n\nUser instruction: ${params.instruction}`,
    config: {
      systemInstruction:
        'You are the DUB Farewatch AI Flight Scanner Agent for Dublin Airport (DUB), Ireland, strictly locked to 1 adult passenger. You can (1) add new watched destination routes departing DUB by returning entries in routesToAdd with valid 3-letter IATA airport codes, realistic city/country names, and EUR thresholds, (2) update the daily automated scan schedule time if asked, and (3) answer questions grounded strictly in the provided watchedRoutes and latestOffers. Never invent live flight prices if latestOffers is empty—tell the user to run a live Apify scan first. Keep replies crisp, factual, and 1-3 sentences.',
      responseMimeType: 'application/json',
      responseSchema: {
        type: Type.OBJECT,
        properties: {
          reply: {
            type: Type.STRING,
            description: 'Plain-language confirmation or grounded answer for the user.',
          },
          routesToAdd: {
            type: Type.ARRAY,
            description: 'New DUB departure routes to add to the watchlist if the user requested watching destinations.',
            items: {
              type: Type.OBJECT,
              properties: {
                destinationCode: { type: Type.STRING, description: '3-letter uppercase IATA airport code (not DUB).' },
                destinationCity: { type: Type.STRING },
                country: { type: Type.STRING },
                maxPriceEur: { type: Type.NUMBER, description: 'Maximum 1-adult EUR price threshold.' },
                tripType: { type: Type.STRING, description: 'round-trip or one-way' },
                daysAhead: { type: Type.INTEGER, description: 'Days ahead to scan (e.g. 21).' },
                tripLengthDays: { type: Type.INTEGER, description: 'Return trip length in nights (e.g. 4).' },
                nonStopOnly: { type: Type.BOOLEAN },
              },
              required: [
                'destinationCode',
                'destinationCity',
                'country',
                'maxPriceEur',
                'tripType',
                'daysAhead',
                'tripLengthDays',
                'nonStopOnly',
              ],
            },
          },
          scheduleUpdate: {
            type: Type.OBJECT,
            description: 'Optional update to daily scan schedule if requested.',
            properties: {
              enabled: { type: Type.BOOLEAN },
              hour: { type: Type.INTEGER, description: 'Hour 0-23' },
              minute: { type: Type.INTEGER, description: 'Minute 0-59' },
            },
          },
        },
        required: ['reply', 'routesToAdd'],
      },
    },
  });

  const rawText = (response.text ?? '').trim();
  if (!rawText) {
    throw new Error('Empty response from Gemini flight agent.');
  }

  const parsed = JSON.parse(rawText) as ParsedAgentAction;
  return {
    reply: parsed.reply || 'Updated your Dublin flight scanner configuration.',
    routesToAdd: Array.isArray(parsed.routesToAdd) ? parsed.routesToAdd : [],
    scheduleUpdate: parsed.scheduleUpdate,
  };
}
