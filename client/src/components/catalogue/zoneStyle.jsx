// Store-zone colour classes (spec 3.3.4). Literal class names so Tailwind keeps them.
import { Coffee, Snowflake, ChefHat, Sandwich, Salad, ConciergeBell, ShoppingBag, Utensils, Package } from 'lucide-react';

export const ZONE = {
  coffee: { bg: 'bg-zone-coffee', tint: 'bg-zone-coffee-tint', text: 'text-zone-coffee', fill: 'fill-zone-coffee', tintFill: 'fill-zone-coffee-tint', stroke: 'stroke-zone-coffee', ring: 'outline-zone-coffee', border: 'border-zone-coffee', icon: Coffee },
  cold: { bg: 'bg-zone-cold', tint: 'bg-zone-cold-tint', text: 'text-zone-cold', fill: 'fill-zone-cold', tintFill: 'fill-zone-cold-tint', stroke: 'stroke-zone-cold', ring: 'outline-zone-cold', border: 'border-zone-cold', icon: Snowflake },
  'food-prep': { bg: 'bg-zone-prep', tint: 'bg-zone-prep-tint', text: 'text-zone-prep', fill: 'fill-zone-prep', tintFill: 'fill-zone-prep-tint', stroke: 'stroke-zone-prep', ring: 'outline-zone-prep', border: 'border-zone-prep', icon: ChefHat },
  bakery: { bg: 'bg-zone-bakery', tint: 'bg-zone-bakery-tint', text: 'text-zone-bakery', fill: 'fill-zone-bakery', tintFill: 'fill-zone-bakery-tint', stroke: 'stroke-zone-bakery', ring: 'outline-zone-bakery', border: 'border-zone-bakery', icon: Sandwich, dark: true },
  salads: { bg: 'bg-zone-salads', tint: 'bg-zone-salads-tint', text: 'text-zone-salads', fill: 'fill-zone-salads', tintFill: 'fill-zone-salads-tint', stroke: 'stroke-zone-salads', ring: 'outline-zone-salads', border: 'border-zone-salads', icon: Salad },
  'hot-food': { bg: 'bg-zone-hot', tint: 'bg-zone-hot-tint', text: 'text-zone-hot', fill: 'fill-zone-hot', tintFill: 'fill-zone-hot-tint', stroke: 'stroke-zone-hot', ring: 'outline-zone-hot', border: 'border-zone-hot', icon: ConciergeBell },
  takeaway: { bg: 'bg-zone-takeaway', tint: 'bg-zone-takeaway-tint', text: 'text-zone-takeaway', fill: 'fill-zone-takeaway', tintFill: 'fill-zone-takeaway-tint', stroke: 'stroke-zone-takeaway', ring: 'outline-zone-takeaway', border: 'border-zone-takeaway', icon: ShoppingBag },
  'food-service': { bg: 'bg-zone-service', tint: 'bg-zone-service-tint', text: 'text-zone-service', fill: 'fill-zone-service', tintFill: 'fill-zone-service-tint', stroke: 'stroke-zone-service', ring: 'outline-zone-service', border: 'border-zone-service', icon: Utensils },
};
const NONE = { bg: 'bg-neutral-solid', tint: 'bg-neutral-bg', text: 'text-neutral-fg', fill: 'fill-neutral-solid', tintFill: 'fill-neutral-bg', stroke: 'stroke-neutral-solid', ring: 'outline-neutral-solid', border: 'border-neutral-solid', icon: Package };
export const zoneStyle = id => ZONE[id] || NONE;

/** Zone colour is not used decoratively (design rules v2); kept as a no-op so callers need no change. */
export function ZoneDot() { return null; }

/** Zone label: the zone name as plain text. */
export function ZoneLabel({ name, className = '' }) {
  return <span className={className}>{name}</span>;
}
