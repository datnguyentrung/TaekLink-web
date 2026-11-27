export type Nullable<T> = T | null;

export type SelectOption<T extends string = string> = {
  value: T;
  label: string;
  description?: string;
};

export type ThemeMode = 'dark' | 'light';
