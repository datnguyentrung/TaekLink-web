import { useMutation } from '@tanstack/react-query';
import { authService } from '../services/auth.service';
import type { SelectTenantRequestDto, SwitchContextRequestDto } from '../api/auth.dto';

export function useLoginMutation() {
  return useMutation({
    mutationFn: (input: { phoneNumber: string; password: string }) => authService.login(input),
  });
}

export function useSelectTenantMutation() {
  return useMutation({
    mutationFn: (request: SelectTenantRequestDto) => authService.selectTenant(request),
  });
}

export function useSwitchContextMutation() {
  return useMutation({
    mutationFn: (request: SwitchContextRequestDto) => authService.switchContext(request),
  });
}

export function useLogoutMutation() {
  return useMutation({
    mutationFn: () => authService.logout(),
  });
}
