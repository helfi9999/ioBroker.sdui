'use strict';

const {isSecurePdfWebInstance} = require('./attachment-web-security');

/**
 * Authorize a private PDF request using the authenticated web identity.
 *
 * @param {object} request Express request.
 * @param {object} webSettings Web adapter settings.
 * @param {string[]} allowedUsers Explicitly permitted ioBroker user IDs.
 * @returns {boolean} Whether the request is authorized.
 */
function mayDownloadPrivatePdf(request, webSettings, allowedUsers) {
  if (
    !isSecurePdfWebInstance(webSettings) ||
    !request ||
    typeof request.isAuthenticated !== 'function' ||
    !Array.isArray(allowedUsers)
  ) {
    return false;
  }

  let authenticated;
  try {
    authenticated = request.isAuthenticated() === true;
  } catch {
    return false;
  }

  if (!authenticated) {
    return false;
  }

  const user = request.user;

  if (
    typeof user !== 'string' ||
    !/^(?:system\.user\.)?[A-Za-z0-9_-]+$/.test(user)
  ) {
    return false;
  }

  const userId = user.startsWith('system.user.')
    ? user
    : `system.user.${user}`;

  return allowedUsers.includes(userId);
}

module.exports = {mayDownloadPrivatePdf};
