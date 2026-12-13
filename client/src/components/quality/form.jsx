// Labelled form controls for the Quality pillar: Field + control with an associated id (spec 3.10 accessibility).
import { useId } from 'react';
import { Field, Input, TextArea, Select } from '@/components/ui';

export function FInput({ label, required, optional, error, help, className, ...rest }) {
  const id = useId();
  return <Field label={withOptional(label, optional)} required={required} error={error} help={help} className={className} htmlFor={id}><Input id={id} invalid={!!error} aria-invalid={!!error || undefined} {...rest} /></Field>;
}
export function FText({ label, required, optional, error, help, className, ...rest }) {
  const id = useId();
  return <Field label={withOptional(label, optional)} required={required} error={error} help={help} className={className} htmlFor={id}><TextArea id={id} invalid={!!error} aria-invalid={!!error || undefined} {...rest} /></Field>;
}
export function FSelect({ label, required, optional, error, help, className, ...rest }) {
  const id = useId();
  return <Field label={withOptional(label, optional)} required={required} error={error} help={help} className={className} htmlFor={id}><Select id={id} aria-invalid={!!error || undefined} {...rest} /></Field>;
}
/** `optional` marks the label "(optional)" — used where most fields are required. */
const withOptional = (label, optional) => optional && label ? <>{label}<span className="font-normal text-ink-500"> (optional)</span></> : label;
/** Read a change event or a raw value. */
export const val = v => (v && v.target ? (v.target.type === 'checkbox' ? v.target.checked : v.target.value) : v);
