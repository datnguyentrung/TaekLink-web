export type ApiErrorPayload = {
  code?: string;
  message?: string;
  error?: string;
  errors?: Record<string, string[] | string> | Array<{ message?: string } | string>;
  status?: number;
};

export type ApiResponse<T> = {
  data: T;
  message?: string;
  status?: number;
};
