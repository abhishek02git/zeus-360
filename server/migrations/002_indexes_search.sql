-- Indexes (spec DATA-006) and full-text search (NAV-048)
CREATE INDEX idx_products_zone ON products(zone_id);
CREATE INDEX idx_products_category ON products(category_id);
CREATE INDEX idx_products_status ON products(status);
CREATE INDEX idx_stock_market ON stock(market_code);
CREATE INDEX idx_orders_market ON orders(market_code, status);
CREATE INDEX idx_orders_wholesaler ON orders(wholesaler_id);
CREATE INDEX idx_orders_date ON orders(order_date);
CREATE INDEX idx_order_lines_order ON order_lines(order_id);
CREATE INDEX idx_order_lines_product ON order_lines(product_id);
CREATE INDEX idx_shipments_status ON shipments(status);
CREATE INDEX idx_shipments_market ON shipments(market_code);
CREATE INDEX idx_shipment_items_ship ON shipment_items(shipment_id);
CREATE INDEX idx_shipment_items_batch ON shipment_items(batch_id);
CREATE INDEX idx_batches_product ON batches(product_id);
CREATE INDEX idx_batches_site ON batches(site_id);
CREATE INDEX idx_tests_product ON tests(product_id);
CREATE INDEX idx_audits_site ON audits(site_id);
CREATE INDEX idx_complaints_status ON complaints(status);
CREATE INDEX idx_complaints_market ON complaints(market_code);
CREATE INDEX idx_documents_category ON documents(category_id, status);
CREATE INDEX idx_documents_type ON documents(type_id);
CREATE INDEX idx_docver_document ON document_versions(document_id);
CREATE INDEX idx_docver_expiry ON document_versions(expiry_date);
CREATE INDEX idx_docprod_product ON document_products(product_id);
CREATE INDEX idx_enquiries_status ON enquiries(status);
CREATE INDEX idx_enqmsg_enquiry ON enquiry_messages(enquiry_id);
CREATE INDEX idx_events_entity ON events(entity, entity_id);
CREATE INDEX idx_comments_entity ON comments(entity, entity_id);
CREATE INDEX idx_metrics ON metrics_monthly(metric, market_code, month);
CREATE INDEX idx_usage ON usage_monthly(market_code, month);
CREATE INDEX idx_notifications_user ON notifications(user_id, read_at);
CREATE INDEX idx_audit_log_created ON audit_log(created_at);
CREATE INDEX idx_audit_log_entity ON audit_log(entity, entity_id);
CREATE INDEX idx_alerts_open ON alerts(resolved_at);
CREATE INDEX idx_npd_stage ON npd_projects(stage);
CREATE INDEX idx_reports_status ON reports(status);
CREATE VIRTUAL TABLE search_index USING fts5(
  type UNINDEXED, entity_id UNINDEXED, title, body, market_code UNINDEXED, commercial UNINDEXED,
  tokenize = 'unicode61 remove_diacritics 2', prefix = '2 3 4'
);
