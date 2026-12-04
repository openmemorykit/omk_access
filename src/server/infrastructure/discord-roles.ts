export interface DiscordRolesLog {
  unauthorized(status: number): void
  failed(status: number | null): void
}
