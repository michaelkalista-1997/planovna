// Edge-safe: no Node/Firebase imports. No refresh tokens: reauthorize after expiry.
export const MCP_SCOPES = Object.freeze(['plans:read', 'plans:draft']);
export function oauthMetadata(origin) {
  const url = new URL(origin);
  if (url.protocol !== 'https:' || url.origin !== origin) throw new Error('Invalid PLANOVNA_ORIGIN');
  const endpoint = op => `${origin}/api/oauth?op=${op}`;
  return {
    authorizationServer: {
      issuer: origin,
      authorization_endpoint: endpoint('authorize'),
      token_endpoint: endpoint('token'),
      registration_endpoint: endpoint('register'),
      // Browser grant revocation is not an RFC 7009 endpoint.
      response_types_supported: ['code'],
      grant_types_supported: ['authorization_code'],
      token_endpoint_auth_methods_supported: ['none'],
      code_challenge_methods_supported: ['S256'],
      scopes_supported: [...MCP_SCOPES],
      authorization_response_iss_parameter_supported: true,
    },
    protectedResource: {
      resource: `${origin}/api/mcp`,
      authorization_servers: [origin],
      scopes_supported: [...MCP_SCOPES],
      bearer_methods_supported: ['header'],
      resource_name: 'Plánovna MCP',
    },
  };
}
