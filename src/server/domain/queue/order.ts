import type { WaitingPlayer } from './queue-state'

export type OrderKey = readonly [returning: number, weight: number, arrival: number]

export function orderKey(player: WaitingPlayer): OrderKey {
  return [player.returning ? 1 : 0, player.weight, -player.joinedAt]
}

export function comparePassage(first: WaitingPlayer, second: WaitingPlayer): number {
  const [firstReturning, firstWeight, firstArrival] = orderKey(first)
  const [secondReturning, secondWeight, secondArrival] = orderKey(second)
  return (secondReturning - firstReturning) || (secondWeight - firstWeight) || (secondArrival - firstArrival)
}

export function inPassageOrder(waiting: readonly WaitingPlayer[]): readonly WaitingPlayer[] {
  return [...waiting].sort(comparePassage)
}
