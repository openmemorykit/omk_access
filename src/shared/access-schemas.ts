import * as v from 'valibot'
import { AccessEvent, EntryError, Outcome, RejectedField, RequestKind } from './access-events'
import type {
  AccessRequest,
  AccessResponse,
  RecordView,
  ListPageData,
  PriorityLevel,
  PriorityPageData,
  QueueView,
  RefusalView,
  ResponseData,
  WaitingView,
} from './access-types'
import {
  ENTRY_LABEL_MAX_LENGTH,
  IDENTIFIER_MAX_LENGTH,
  MAX_RECORDS,
  PAGE_MAX,
  PAGE_SIZE,
  PLAYER_NAME_MAX_LENGTH,
  PRIORITY_LEVELS_MAX,
  PRIORITY_NAME_PATTERN,
  PRIORITY_WEIGHT_MAX,
  PRIORITY_WEIGHT_MIN,
  QUEUE_MAX,
  QUEUE_PAGE_MAX,
  RECENT_REFUSALS_MAX,
  REQUEST_ID_MAX,
} from './limits'
import { refusingReservedKeys } from './reserved-keys'

const FIRST = 1
const NONE = 0

function integerBetween(min: number, max: number): v.GenericSchema<number> {
  return v.pipe(v.number(), v.safeInteger(), v.minValue(min), v.maxValue(max))
}

function boundedText(maxLength: number): v.GenericSchema<string> {
  return v.pipe(v.string(), v.maxLength(maxLength))
}

function readonlyList<Item>(item: v.GenericSchema<Item>, maxLength: number): v.GenericSchema<readonly Item[]> {
  return v.pipe(v.array(item), v.maxLength(maxLength), v.readonly())
}

const RequestIdSchema = integerBetween(FIRST, REQUEST_ID_MAX)
const IdentifierSchema = boundedText(IDENTIFIER_MAX_LENGTH)
const LabelSchema = boundedText(ENTRY_LABEL_MAX_LENGTH)
const PlayerNameSchema = boundedText(PLAYER_NAME_MAX_LENGTH)
const LevelNameSchema = v.pipe(v.string(), v.regex(PRIORITY_NAME_PATTERN))
const NullableLevelNameSchema = v.nullable(LevelNameSchema)
const PageSchema = integerBetween(FIRST, PAGE_MAX)
const QueuePageSchema = integerBetween(FIRST, QUEUE_PAGE_MAX)
const NonNegativeIntegerSchema = integerBetween(NONE, Number.MAX_SAFE_INTEGER)

export const PriorityLevelSchema: v.GenericSchema<PriorityLevel> = v.strictObject({
  name: LevelNameSchema,
  weight: integerBetween(PRIORITY_WEIGHT_MIN, PRIORITY_WEIGHT_MAX),
})

const LevelsSchema = readonlyList(PriorityLevelSchema, PRIORITY_LEVELS_MAX)

export const RecordViewSchema: v.GenericSchema<RecordView> = v.strictObject({
  identifier: IdentifierSchema,
  label: LabelSchema,
  addedAt: NonNegativeIntegerSchema,
  online: v.boolean(),
  allowed: v.boolean(),
  priority: NullableLevelNameSchema,
})

const RecordListSchema = readonlyList(RecordViewSchema, PAGE_SIZE)

export const RefusalViewSchema: v.GenericSchema<RefusalView> = v.strictObject({
  identifier: IdentifierSchema,
  playerName: PlayerNameSchema,
  refusedAt: NonNegativeIntegerSchema,
})

export const ListPageDataSchema: v.GenericSchema<ListPageData> = v.strictObject({
  whitelistEnabled: v.boolean(),
  page: PageSchema,
  pageCount: PageSchema,
  total: integerBetween(NONE, MAX_RECORDS),
  entries: RecordListSchema,
})

export const PriorityPageDataSchema: v.GenericSchema<PriorityPageData> = v.strictObject({
  page: PageSchema,
  pageCount: PageSchema,
  total: integerBetween(NONE, MAX_RECORDS),
  entries: RecordListSchema,
})

const WaitingViewSchema: v.GenericSchema<WaitingView> = v.strictObject({
  position: integerBetween(FIRST, QUEUE_MAX),
  playerName: PlayerNameSchema,
  levelName: NullableLevelNameSchema,
  waitedMs: NonNegativeIntegerSchema,
})

export const QueueViewSchema: v.GenericSchema<QueueView> = v.strictObject({
  enabled: v.boolean(),
  capacity: NonNegativeIntegerSchema,
  occupied: NonNegativeIntegerSchema,
  page: QueuePageSchema,
  pageCount: QueuePageSchema,
  total: integerBetween(NONE, QUEUE_MAX),
  waiting: readonlyList(WaitingViewSchema, PAGE_SIZE),
})

type Tagged<Field extends string, Tag extends string, Fields extends v.ObjectEntries> = v.StrictObjectSchema<
  Record<Field, v.LiteralSchema<Tag, undefined>> & Fields,
  undefined
>

function tagged<Field extends string, Tag extends string, Fields extends v.ObjectEntries>(field: Field, tag: Tag, fields: Fields): Tagged<Field, Tag, Fields> {
  return v.strictObject({ [field]: v.literal(tag), ...fields })
}

function requestOf<Kind extends string, Fields extends v.ObjectEntries>(kind: Kind, fields: Fields): Tagged<'kind', Kind, { readonly requestId: typeof RequestIdSchema } & Fields> {
  return tagged('kind', kind, { requestId: RequestIdSchema, ...fields })
}

function dataOf<Kind extends string, Fields extends v.ObjectEntries>(kind: Kind, fields: Fields): Tagged<'kind', Kind, Fields> {
  return tagged('kind', kind, fields)
}

function responseOf<OutcomeTag extends string, Fields extends v.ObjectEntries>(outcome: OutcomeTag, fields: Fields): Tagged<'outcome', OutcomeTag, { readonly requestId: typeof RequestIdSchema } & Fields> {
  return tagged('outcome', outcome, { requestId: RequestIdSchema, ...fields })
}

const RequestVariantsSchema: v.GenericSchema<AccessRequest> = v.variant('kind', [
  requestOf(RequestKind.ListPage, { page: PageSchema }),
  requestOf(RequestKind.AddEntry, { identifier: IdentifierSchema, label: LabelSchema }),
  requestOf(RequestKind.RemoveEntry, { identifier: IdentifierSchema }),
  requestOf(RequestKind.SetWhitelistEnabled, { enabled: v.boolean() }),
  requestOf(RequestKind.RecentRefusals, {}),
  requestOf(RequestKind.PriorityPage, { page: PageSchema }),
  requestOf(RequestKind.SetPriority, { identifier: IdentifierSchema, priority: NullableLevelNameSchema, label: v.exactOptional(LabelSchema) }),
  requestOf(RequestKind.QueuePage, { page: QueuePageSchema }),
  requestOf(RequestKind.SetQueueEnabled, { enabled: v.boolean() }),
  requestOf(RequestKind.AdminStatus, {}),
  requestOf(RequestKind.RemoveRecord, { identifier: IdentifierSchema }),
])

const NullableRecordSchema = v.nullable(RecordViewSchema)

export const ResponseDataSchema: v.GenericSchema<ResponseData> = v.variant('kind', [
  dataOf(RequestKind.ListPage, { page: ListPageDataSchema, levels: LevelsSchema }),
  dataOf(RequestKind.AddEntry, { entry: RecordViewSchema, levels: LevelsSchema }),
  dataOf(RequestKind.RemoveEntry, { entry: NullableRecordSchema, levels: LevelsSchema }),
  dataOf(RequestKind.SetWhitelistEnabled, { enabled: v.boolean() }),
  dataOf(RequestKind.RecentRefusals, { refusals: readonlyList(RefusalViewSchema, RECENT_REFUSALS_MAX) }),
  dataOf(RequestKind.PriorityPage, { page: PriorityPageDataSchema, levels: LevelsSchema }),
  dataOf(RequestKind.SetPriority, { entry: NullableRecordSchema, levels: LevelsSchema }),
  dataOf(RequestKind.QueuePage, { view: QueueViewSchema }),
  dataOf(RequestKind.SetQueueEnabled, { enabled: v.boolean() }),
  dataOf(RequestKind.AdminStatus, { admin: v.boolean(), levels: LevelsSchema }),
  dataOf(RequestKind.RemoveRecord, { identifier: IdentifierSchema }),
])

const ResponseVariantsSchema: v.GenericSchema<AccessResponse> = v.variant('outcome', [
  responseOf(Outcome.Done, { data: ResponseDataSchema }),
  responseOf(Outcome.Rejected, {
    error: v.picklist(Object.values(EntryError)),
    field: v.exactOptional(v.picklist(Object.values(RejectedField))),
  }),
  responseOf(Outcome.Forbidden, {}),
  responseOf(Outcome.Throttled, {}),
])

export const AccessRequestSchema = refusingReservedKeys(RequestVariantsSchema)
export const AccessResponseSchema = refusingReservedKeys(ResponseVariantsSchema)

export const AdminStatusStaleSchema = v.null()

export const ACCESS_EVENT_SCHEMAS = {
  [AccessEvent.Request]: AccessRequestSchema,
  [AccessEvent.Response]: AccessResponseSchema,
  [AccessEvent.AdminStatusStale]: AdminStatusStaleSchema,
} as const
