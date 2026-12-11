// y-websocket wire protocol helpers.
import * as encoding from 'lib0/encoding';
import * as decoding from 'lib0/decoding';
import * as syncProtocol from 'y-protocols/sync';
import * as awarenessProtocol from 'y-protocols/awareness';
import { hasRole } from '../config/constants.js';

export const MSG_SYNC = 0;
export const MSG_AWARENESS = 1;
export const ORIGIN_LOAD = 'load'; // transaction origin used when replaying from DB

export function send(ws, buf) {
  if (ws.readyState === 1) ws.send(buf, (err) => err && ws.close());
}

/** Tell the new client what we have (it replies with what we're missing). */
export function sendSyncStep1(ws, doc) {
  const enc = encoding.createEncoder();
  encoding.writeVarUint(enc, MSG_SYNC);
  syncProtocol.writeSyncStep1(enc, doc);
  send(ws, encoding.toUint8Array(enc));
}

/** Send everyone's current cursor/presence to a new client. */
export function sendAwareness(ws, doc) {
  const states = doc.awareness.getStates();
  if (states.size === 0) return;
  const enc = encoding.createEncoder();
  encoding.writeVarUint(enc, MSG_AWARENESS);
  encoding.writeVarUint8Array(enc, awarenessProtocol.encodeAwarenessUpdate(doc.awareness, [...states.keys()]));
  send(ws, encoding.toUint8Array(enc));
}

/**
 * Handle one binary message from a client.
 * `ws.role` was set at upgrade time. Viewers may READ (step1) and share presence,
 * but their writes (step2 / update) are silently dropped.
 */
export function handleMessage(ws, doc, data) {
  try {
    const decoder = decoding.createDecoder(data);
    const type = decoding.readVarUint(decoder);

    if (type === MSG_SYNC) {
      const enc = encoding.createEncoder();
      encoding.writeVarUint(enc, MSG_SYNC);

      if (hasRole(ws.role, 'editor')) {
        syncProtocol.readSyncMessage(decoder, enc, doc, ws);
      } else {
        const syncType = decoding.readVarUint(decoder);
        if (syncType === syncProtocol.messageYjsSyncStep1) {
          syncProtocol.readSyncStep1(decoder, enc, doc); // viewer asks for state: allowed
        }
        // step2 / update from a viewer: dropped on purpose
      }
      if (encoding.length(enc) > 1) send(ws, encoding.toUint8Array(enc));
    } else if (type === MSG_AWARENESS) {
      awarenessProtocol.applyAwarenessUpdate(doc.awareness, decoding.readVarUint8Array(decoder), ws);
    }
  } catch (err) {
    console.error('[sync] bad message', err.message);
  }
}
