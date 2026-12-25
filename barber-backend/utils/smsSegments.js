"use strict";

// How many SMS a text costs. Greek (and emoji) force Unicode, where one SMS holds 70
// characters and each part of a longer message 67. Plain Latin text uses GSM-7: 160 / 153.
// Mirrored in barber-frontend/src/utils/smsSegments.js.
const GSM_BASIC =
  "@£$¥èéùìòÇ\nØø\rÅåΔ_ΦΓΛΩΠΨΣΘΞÆæßÉ !\"#¤%&'()*+,-./0123456789:;<=>?¡ABCDEFGHIJKLMNOPQRSTUVWXYZÄÖÑÜ§¿abcdefghijklmnopqrstuvwxyzäöñüà";
const GSM_EXTENDED = "^{}\\[~]|€";

function smsSegments(text = "") {
  const value = String(text || "");
  let gsm = true;
  let gsmLength = 0;
  for (const ch of value) {
    if (GSM_BASIC.includes(ch)) gsmLength += 1;
    else if (GSM_EXTENDED.includes(ch)) gsmLength += 2;
    else {
      gsm = false;
      break;
    }
  }
  if (gsm) {
    const length = gsmLength;
    const parts = length === 0 ? 0 : length <= 160 ? 1 : Math.ceil(length / 153);
    return { encoding: "GSM-7", length, parts, perPart: length <= 160 ? 160 : 153 };
  }
  const length = value.length; // UTF-16 units: an emoji counts as 2
  const parts = length === 0 ? 0 : length <= 70 ? 1 : Math.ceil(length / 67);
  return { encoding: "Unicode", length, parts, perPart: length <= 70 ? 70 : 67 };
}

module.exports = { smsSegments };
