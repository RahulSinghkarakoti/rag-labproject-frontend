import { api } from "./client";

export interface UserProfile {
  id: number;
  email: string;
  name?: string | null;
  role?: string;
  is_verified?: boolean;
}

export const authApi = {
  me: () => api.get<UserProfile>("/auth/me"),
  logout: () => api.post<{ message: string }>("/auth/logout", {}),
};
