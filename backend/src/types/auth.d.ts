// src/types/auth.d.ts
// Declaration merging for Fastify request object to add typed user and org contexts.

import { FastifyRequest } from 'fastify';
import { JWTPayload } from 'jose';
import { MembershipRole } from '@prisma/client';

declare module 'fastify' {
  interface FastifyRequest {
    /**
     * User information extracted from a verified OIDC token.
     * Includes the OIDC `sub` claim (user id) and optional email fields.
     */
    user?: {
      sub: string;
      email?: string;
      email_verified?: boolean;
      orgClaim?: string; // optional custom claim for organization
    };

    /**
     * Organization context resolved after authentication.
     * `id` is the Organization UUID, `role` is the membership role of the user.
     */
    org?: {
      id: string;
      role: MembershipRole;
    };
  }
}
