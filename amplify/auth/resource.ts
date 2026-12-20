import { defineAuth } from '@aws-amplify/backend';

/**
 * Amazon Cognito user pool. Volunteers sign up with email.
 * Roles: "coordinators" = administrators, "managers" = collection point managers,
 * everyone else is a volunteer. Members of the "coordinators" group can post/edit shelter requests and load demo data
 * (enforced in the stock-ops Lambda when ENFORCE_ROLES=true).
 */
export const auth = defineAuth({
  loginWith: {
    email: true,
  },
  userAttributes: {
    preferredUsername: {
      required: false,
      mutable: true,
    },
  },
  groups: ['coordinators', 'managers'],
});
