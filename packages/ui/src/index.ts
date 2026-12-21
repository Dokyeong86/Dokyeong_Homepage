/**
 * @dokyeong/ui — Instrument core components (HP-017, docs/design/system/COMPONENTS.md v1.1.1).
 * Styles: import `@dokyeong/ui/styles.css` together with `@dokyeong/design-tokens/tokens.css`.
 */
export const UI_PACKAGE_VERSION = "0.1.0";
export { cssVar, type CommonTokenName } from "./tokens.ts";
export { formatTick, formatSpoken } from "./internal.ts";
export {
  Button,
  type ButtonProps,
  type ButtonSize,
  type ButtonVariant,
} from "./components/button.ts";
export { Link, type LinkProps, type LinkVariant } from "./components/link.ts";
export {
  TextField,
  Select,
  type TextFieldProps,
  type TextFieldType,
  type SelectProps,
  type SelectOption,
} from "./components/field.ts";
export { Checkbox, Switch, type CheckboxProps, type SwitchProps } from "./components/checkbox.ts";
export {
  StatusChip,
  Tag,
  type StatusTone,
  type TagProps,
  type TagVariant,
} from "./components/chip.ts";
export {
  ProvenanceMarker,
  ProvenanceList,
  ProvenanceUnverified,
  sourceItemId,
  type ProvenanceItem,
  type ProvenanceListProps,
  type ProvenanceMarkerProps,
} from "./components/provenance.ts";
export {
  AccessReceipt,
  receiptRows,
  type AccessReceiptProps,
  type ConnectionPolicy,
  type ReceiptVariant,
  type ScopeGrant,
} from "./components/receipt.ts";
export {
  DataTable,
  type Column,
  type DataTableProps,
  type Row,
  type SortDirection,
} from "./components/table.ts";
export { Dialog, Sheet, type DialogProps, type SheetProps } from "./components/dialog.ts";
