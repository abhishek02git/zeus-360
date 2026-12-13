-- Supply chain & KPI module (020): indexes for delivered-date KPIs and shipment/order lookups.
CREATE INDEX IF NOT EXISTS idx_orders_delivered ON orders(delivered_date);
CREATE INDEX IF NOT EXISTS idx_order_shipments_ship ON order_shipments(shipment_id);
CREATE INDEX IF NOT EXISTS idx_shipment_ms_ship ON shipment_milestones(shipment_id);
CREATE INDEX IF NOT EXISTS idx_complaints_raised ON complaints(raised_at);
