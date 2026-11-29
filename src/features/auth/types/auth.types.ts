export type AuthUserStatus =
  | 'ACTIVE'
  | 'LOCKED'
  | 'DISABLED'
  | 'BANNED'
  | 'PENDING'
  | 'DEACTIVATED'
  | (string & {});

export type SystemRole =
  | 'SUPER_ADMIN'
  | 'SYSTEM_ADMIN'
  | 'ROLE_STUDENT'
  | 'ROLE_PARENT'
  | 'ROLE_ASSISTANT'
  | 'ROLE_COACH'
  | 'ROLE_MANAGER_SENIOR'
  | 'ROLE_HEAD_COACH'
  | 'ROLE_DEVELOPER'
  | (string & {});

export type RelationshipType = 'OWNER' | 'GUARDIAN' | 'MANAGER' | (string & {});

export type TenantStatus = 'ACTIVE' | 'INACTIVE' | 'SUSPENDED' | (string & {});

export type TenantInfo = {
  tenantId: string;
  code: string;
  path: string;
  name: string;
  status: TenantStatus;
};

export type PublicTenantInfo = {
  tenantId: string;
  path: string;
  name: string;
  status: TenantStatus;
};

export type AuthUser = {
  userId: string;
  phoneNumber: string;
  status: AuthUserStatus;
  roles: SystemRole[];
  permissions: string[];
};

export type UserContext = {
  userPersonId: string;
  personId: string;
  relationshipType: RelationshipType | null;
  personCode: string | null;
  displayName: string;
  gender: boolean | null;
  faceImagePath?: string | null;
};

export type AuthStatus =
  | 'bootstrapping'
  | 'anonymous'
  | 'selecting-tenant'
  | 'selecting-context'
  | 'authenticated'
  | 'recoverable-error';

export type AuthProvider = 'legacy' | 'supabase' | 'guest';
export type AuthMethod = 'password' | 'google' | 'guest';

export type SupabaseAuthUser = {
  id: string;
  email: string | null;
  fullName: string | null;
  avatarUrl: string | null;
  provider: string;
};

export type AuthTokens = {
  accessToken: string;
  refreshToken: string;
};

export type AuthSnapshot = {
  user: AuthUser;
  activeTenant: TenantInfo | null;
  availableTenants: TenantInfo[];
  requiresTenantSelection: boolean;
  activeContext: UserContext | null;
  availableContexts: UserContext[];
  requiresContextSelection: boolean;
};
