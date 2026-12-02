import type { FrameworkBridge } from '../application/ports'

export const NO_FRAMEWORK_BRIDGE: FrameworkBridge = {
  groupOf: () => null,
  groupOfConnecting: () => Promise.resolve(null),
}
