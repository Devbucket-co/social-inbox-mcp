export class ChannelRejected extends Error {
  constructor(
    message: string,
    readonly code: number | undefined
  ) {
    super(message)
    this.name = "ChannelRejected"
  }
}

export class ChannelUncertain extends Error {
  constructor(cause: unknown) {
    super("The app did not confirm the request.", { cause })
    this.name = "ChannelUncertain"
  }
}
