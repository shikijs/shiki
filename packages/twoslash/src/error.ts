export class ShikiTwoslashError extends Error {
  constructor(message: string, options?: ErrorOptions) {
    super(message, options)
    this.name = 'ShikiTwoslashError'
  }
}
