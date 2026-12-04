declare module 'https' {
  export interface IncomingMessage {
    readonly statusCode?: number | undefined
    readonly headers: Readonly<Record<string, string | readonly string[] | undefined>>
    setEncoding(encoding: 'utf8'): this
    on(event: 'data' | 'end' | 'error', listener: (chunk: string) => void): this
    destroy(): this
  }
  export interface ClientRequest {
    on(event: 'error', listener: () => void): this
    destroy(): this
  }
  export interface RequestOptions {
    readonly headers: Readonly<Record<string, string>>
  }
  export function get(url: string, options: RequestOptions, callback: (reply: IncomingMessage) => void): ClientRequest
}
