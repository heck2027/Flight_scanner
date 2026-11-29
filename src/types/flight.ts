export type TripType = 'round-trip' | 'one-way';

export interface WatchedRoute {
  id: string;
  destinationCode: string; // 3-letter IATA e.g. LIS, BCN, LHR
  destinationCity: string;
  country: string;
  maxPriceEur: number;
  tripType: TripType;
  /** Days from scan date for rolling daily departure scans (e.g. 21 days out) */
  daysAhead: number;
  /** Length of stay in nights when tripType is 'round-trip' */
  tripLengthDays: number;
  /** Optional fixed departure date YYYY-MM-DD (overrides rolling daysAhead when set) */
  fixedDepartureDate?: string;
  fixedReturnDate?: string;
  nonStopOnly: boolean;
  active: boolean;
  createdAt: string;
}

export interface FlightSegment {
  departureIata: string;
  departureAt: string;
  arrivalIata: string;
  arrivalAt: string;
  carrierCode: string;
  flightNumber: string;
  duration: string;
  aircraftCode?: string;
}

export interface FlightItinerary {
  direction: 'outbound' | 'return';
  duration: string;
  stops: number;
  segments: FlightSegment[];
}

export type DealRecommendation = 'Book Now' | 'Watch' | 'Skip';

export interface FlightOffer {
  id: string;
  routeId: string;
  scanId: string;
  scannedAt: string;
  originCode: 'DUB';
  destinationCode: string;
  destinationCity: string;
  adults: 1;
  tripType: TripType;
  departureDate: string;
  returnDate?: string;
  priceTotal: number;
  currency: string;
  targetMaxEur: number;
  belowThreshold: boolean;
  savingsEur: number;
  carrierCodes: string[];
  primaryCarrier: string;
  outboundStops: number;
  outboundDuration: string;
  returnDuration?: string;
  bookableSeats?: number;
  itineraries: FlightItinerary[];
  aiRecommendation?: DealRecommendation;
  aiValueNote?: string;
  source: string;
}

export interface FlightAlert {
  id: string;
  offerId: string;
  routeId: string;
  scanId: string;
  createdAt: string;
  destinationCode: string;
  destinationCity: string;
  departureDate: string;
  returnDate?: string;
  tripType: TripType;
  priceTotal: number;
  currency: string;
  targetMaxEur: number;
  savingsEur: number;
  primaryCarrier: string;
  outboundStops: number;
  outboundDuration: string;
  aiNote: string;
  read: boolean;
}

export interface ScanRouteOutcome {
  routeId: string;
  destinationCode: string;
  destinationCity: string;
  departureDate: string;
  returnDate?: string;
  offersFound: number;
  lowestPriceEur: number | null;
  alertsTriggered: number;
  error?: string;
}

export interface ScanRun {
  id: string;
  startedAt: string;
  completedAt: string;
  durationMs: number;
  trigger: 'scheduled' | 'manual' | 'single-route';
  status: 'completed' | 'partial' | 'failed';
  routesScanned: number;
  totalOffersFound: number;
  alertsTriggered: number;
  lowestFareEur: number | null;
  errorMessage?: string;
  routeOutcomes: ScanRouteOutcome[];
}

export interface DailyScheduleConfig {
  enabled: boolean;
  hour: number; // 0-23
  minute: number; // 0-59
  timezone: string; // e.g. 'Europe/Dublin'
  actorId: string; // e.g. 'kuezi~flight-offers-api'
  maxOffersPerRoute: number;
  currencyCode: 'EUR';
}

export interface AgentBriefing {
  scanId: string;
  generatedAt: string;
  headline: string;
  briefing: string;
  topPickOfferId?: string;
  model: string;
}

export interface AppStatePayload {
  origin: {
    code: 'DUB';
    name: 'Dublin Airport';
    country: 'Ireland';
  };
  passengers: {
    adults: 1;
  };
  integrations: {
    apifyConfigured: boolean;
    geminiConfigured: boolean;
    actorId: string;
  };
  scheduler: {
    config: DailyScheduleConfig;
    nextRunAt: string | null;
    isScanning: boolean;
    activeScanRoute: string | null;
  };
  routes: WatchedRoute[];
  offers: FlightOffer[];
  alerts: FlightAlert[];
  scanRuns: ScanRun[];
  latestBriefing: AgentBriefing | null;
}

export interface AgentCommandResponse {
  reply: string;
  addedRoutes: WatchedRoute[];
  updatedSchedule?: DailyScheduleConfig;
}
