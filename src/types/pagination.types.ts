export type PaginationParams = {
  page?: number;
  size?: number;
  sort?: string;
};

export type PaginatedResponse<T> = {
  items: T[];
  totalElements: number;
  totalPages: number;
  page: number;
  size: number;
};
