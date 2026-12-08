import type { HttpGet, HttpReply } from '../../src/server/application/ports'

export interface SentRequest {
  readonly url: string
  readonly headers: Readonly<Record<string, string>>
}

export class FakeHttpGet implements HttpGet {
  readonly sent: SentRequest[] = []
  answer: (url: string) => Promise<HttpReply | null> = () => Promise.resolve(null)

  get(url: string, headers: Readonly<Record<string, string>>): Promise<HttpReply | null> {
    this.sent.push({ url, headers })
    return this.answer(url)
  }
}

export function httpReply(status: number, body: unknown): HttpReply {
  return { status, body: JSON.stringify(body), headers: {} }
}

export const NEVER_ANSWERS = (): Promise<HttpReply | null> => new Promise(() => undefined)
