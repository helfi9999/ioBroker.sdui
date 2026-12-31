'use strict';

/**
 * Check whether a web instance meets the minimum requirements
 * for delivering private SDUI documents.
 *
 * @param {object} settings Web adapter settings.
 * @returns {boolean} True only when authentication and HTTPS are enabled.
 */
function isSecurePdfWebInstance(settings) {
  return (
    settings !== null &&
    typeof settings === 'object' &&
    settings.auth === true &&
    settings.secure === true
  );
}

module.exports = {isSecurePdfWebInstance};
