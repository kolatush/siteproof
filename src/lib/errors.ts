/** An error whose message is safe and useful to show the person. */
export class UserError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "UserError";
  }
}
export const fail = (msg: string): never => {
  throw new UserError(msg);
};
