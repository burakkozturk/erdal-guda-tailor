import { request } from './client';
import type { UserResponse } from '../types/auth';

export function getUsers(): Promise<UserResponse[]> {
  return request<UserResponse[]>('/users');
}

export function resetUserPassword(id: number, newPassword?: string): Promise<{ message: string }> {
  return request<{ message: string }>(`/users/${id}/reset-password`, {
    method: 'PUT',
    body: newPassword ? { newPassword } : {},
  });
}
