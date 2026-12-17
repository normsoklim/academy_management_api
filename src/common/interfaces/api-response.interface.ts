export interface ApiSuccessResponse<T> {
  success: true;
  statusCode: number;
  message: string;
  data: T;
  meta: Record<string, unknown> | null;
  timestamp: string;
  path: string;
  requestId: string | null;
}

export interface ApiErrorDetail {
  field: string;
  messages: string[];
}

export interface ApiErrorResponse {
  success: false;
  statusCode: number;
  error: string;
  message: string;
  details: ApiErrorDetail[] | null;
  timestamp: string;
  path: string;
  requestId: string | null;
}
