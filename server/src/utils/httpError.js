/** Throw `new HttpError(404, 'Room not found')` anywhere; errorHandler turns it into JSON. */
export class HttpError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}
