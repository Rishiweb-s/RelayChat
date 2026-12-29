export interface ApiSuccessResponse<T> {
  success: true;
  data: T;
  meta?: {
    nextCursor?: string | null;
    hasMore?: boolean;
  };
}

export interface ApiErrorResponse {
  success: false;
  error: {
    code: string;
    message: string;
    details?: { field: string; message: string }[];
  };
  requestId?: string;
}

export type ApiEnvelope<T> = ApiSuccessResponse<T> | ApiErrorResponse;

export interface HealthData {
  status: string;
  service: string;
  uptimeSeconds: number;
  timestamp: string;
}

export interface ReadyData {
  status: 'ready' | 'not_ready';
  database: 'unconfigured' | 'disconnected' | 'connecting' | 'connected' | 'disconnecting';
  timestamp: string;
}
