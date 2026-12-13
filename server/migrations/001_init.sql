-- Generated from docs/ZEUS-360-SPEC.md section 6.1 (scripts/extract-ddl.py)
CREATE TABLE users (
  id INTEGER PRIMARY KEY, email TEXT NOT NULL UNIQUE COLLATE NOCASE,
  first_name TEXT NOT NULL, last_name TEXT NOT NULL, job_title TEXT, phone TEXT,
  org TEXT NOT NULL CHECK (org IN ('circle_k','zeus')),
  role TEXT NOT NULL CHECK (role IN ('ck_category','ck_ops','ck_compliance','ck_viewer','zeus_am','zeus_qa','zeus_admin')),
  org_admin INTEGER NOT NULL DEFAULT 0, all_markets INTEGER NOT NULL DEFAULT 0,
  status TEXT NOT NULL DEFAULT 'invited' CHECK (status IN ('invited','active','locked','deactivated')),
  password_hash TEXT, password_changed_at TEXT, must_change_password INTEGER NOT NULL DEFAULT 0,
  failed_logins INTEGER NOT NULL DEFAULT 0, locked_until TEXT, last_login_at TEXT,
  timezone TEXT DEFAULT 'Europe/Dublin', locale TEXT DEFAULT 'en-GB',
  prefs TEXT NOT NULL DEFAULT '{}',            -- JSON: default_market, default_range, landing, nav_collapsed
  notify_prefs TEXT NOT NULL DEFAULT '{}',     -- JSON: { <type group>: 'immediate'|'digest'|'off' }
  terms_accepted_at TEXT, invited_by INTEGER REFERENCES users(id), erased_at TEXT,
  created_at TEXT, updated_at TEXT);

CREATE TABLE user_markets (user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  market_code TEXT NOT NULL REFERENCES markets(code), PRIMARY KEY (user_id, market_code));

CREATE TABLE sessions (              -- refresh tokens
  id INTEGER PRIMARY KEY, user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  token_hash TEXT NOT NULL UNIQUE, family TEXT NOT NULL, user_agent TEXT, ip TEXT,
  created_at TEXT NOT NULL, last_used_at TEXT, expires_at TEXT NOT NULL, revoked_at TEXT);

CREATE TABLE auth_tokens (           -- invitations and password resets
  id INTEGER PRIMARY KEY, user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  kind TEXT NOT NULL CHECK (kind IN ('invite','reset')), token_hash TEXT NOT NULL UNIQUE,
  expires_at TEXT NOT NULL, used_at TEXT, created_at TEXT NOT NULL);

CREATE TABLE markets (code TEXT PRIMARY KEY, name TEXT NOT NULL, countries TEXT NOT NULL,   -- JSON ISO codes
  sites INTEGER, currency TEXT NOT NULL DEFAULT 'EUR', timezone TEXT, sort INTEGER, active INTEGER NOT NULL DEFAULT 1);

CREATE TABLE wholesalers (id INTEGER PRIMARY KEY, name TEXT NOT NULL, address TEXT, contact TEXT,
  active INTEGER NOT NULL DEFAULT 1,
  source TEXT NOT NULL DEFAULT 'seed', external_id TEXT, synced_at TEXT);

CREATE TABLE wholesaler_markets (wholesaler_id INTEGER NOT NULL REFERENCES wholesalers(id),
  market_code TEXT NOT NULL REFERENCES markets(code), PRIMARY KEY (wholesaler_id, market_code));

CREATE TABLE zones (id TEXT PRIMARY KEY, name TEXT NOT NULL, color TEXT NOT NULL, tint TEXT NOT NULL,
  icon TEXT NOT NULL, hotspot_x REAL, hotspot_y REAL, chip_x REAL, chip_y REAL, sort INTEGER);

CREATE TABLE product_categories (id TEXT PRIMARY KEY, name TEXT NOT NULL, shape_class TEXT NOT NULL
  CHECK (shape_class IN ('round','flat','box','bag','stick','other')), silhouette TEXT, sort INTEGER);

CREATE TABLE families (id TEXT PRIMARY KEY, name TEXT NOT NULL, icon TEXT, quick_access INTEGER NOT NULL DEFAULT 0, sort INTEGER);

CREATE TABLE sites (id INTEGER PRIMARY KEY, code TEXT UNIQUE, name TEXT NOT NULL, display_name TEXT NOT NULL,
  kind TEXT NOT NULL CHECK (kind IN ('manufacturing','warehouse')), city TEXT, country TEXT, address TEXT,
  description TEXT, capacity TEXT, families TEXT, status TEXT NOT NULL DEFAULT 'approved'
  CHECK (status IN ('approved','conditional','suspended')), approved_year INTEGER,
  created_at TEXT, updated_at TEXT, source TEXT NOT NULL DEFAULT 'seed', external_id TEXT, synced_at TEXT);

CREATE TABLE settings (key TEXT PRIMARY KEY, value TEXT NOT NULL, updated_by INTEGER, updated_at TEXT);

CREATE TABLE kpi_definitions (metric TEXT PRIMARY KEY, name TEXT NOT NULL, unit TEXT NOT NULL,
  pillar TEXT, good_direction TEXT NOT NULL CHECK (good_direction IN ('up','down')),
  target REAL, target_op TEXT CHECK (target_op IN ('>=','<=','=')), amber_margin REAL,
  aggregation TEXT NOT NULL CHECK (aggregation IN ('avg','sum','last','ratio')),
  mode TEXT NOT NULL DEFAULT 'seed' CHECK (mode IN ('seed','computed')),
  definition TEXT NOT NULL, method TEXT, commercial INTEGER NOT NULL DEFAULT 0);

CREATE TABLE sequences (prefix TEXT NOT NULL, year INTEGER NOT NULL, next INTEGER NOT NULL, PRIMARY KEY (prefix, year));

CREATE TABLE products (
  id INTEGER PRIMARY KEY, sku TEXT NOT NULL UNIQUE, name TEXT NOT NULL, tile_label TEXT, description TEXT,
  zone_id TEXT REFERENCES zones(id), category_id TEXT REFERENCES product_categories(id),
  family_id TEXT REFERENCES families(id), application TEXT, category_label TEXT,
  material TEXT, material_long TEXT, material_group TEXT CHECK (material_group IN ('paper_board','plastic','compostable','wood','other')),
  size TEXT, capacity_ml INTEGER, fits TEXT, fits_product_id INTEGER REFERENCES products(id), use_note TEXT,
  weight_g REAL, weight_tol TEXT, diameter_mm REAL, width_mm REAL, length_mm REAL, height_mm REAL, gusset_mm REAL, dim_tol TEXT,
  colour TEXT, print TEXT, gsm INTEGER, wall TEXT,
  units_per_sleeve INTEGER, case_qty INTEGER, case_l_mm REAL, case_w_mm REAL, case_h_mm REAL, case_weight_kg REAL,
  cbm REAL, cases_per_layer INTEGER, layers_per_pallet INTEGER, pallet_cases INTEGER, pallet_type TEXT,
  gtin TEXT, case_gtin TEXT, origin TEXT, site_id INTEGER REFERENCES sites(id), hs_code TEXT,
  lead_time_days INTEGER, moq_cases INTEGER, storage TEXT,
  price_minor INTEGER, currency TEXT, price_valid_from TEXT, price_valid_to TEXT, price_basis TEXT,
  recycled_pct INTEGER, recyclable INTEGER, recycling_stream TEXT, fibre_cert TEXT CHECK (fibre_cert IN ('FSC','PEFC','none')),
  ppwr_status TEXT, co2e_kg_per_1000 REAL, notes TEXT,
  status TEXT NOT NULL DEFAULT 'review_required' CHECK (status IN ('approved','review_required','in_development','discontinued')),
  range_status TEXT NOT NULL DEFAULT 'core' CHECK (range_status IN ('core','reference')),
  featured INTEGER NOT NULL DEFAULT 0, featured_sort INTEGER, art TEXT,
  provisional_fields TEXT NOT NULL DEFAULT '[]', sku_provisional INTEGER NOT NULL DEFAULT 0,
  created_at TEXT, updated_at TEXT, source TEXT NOT NULL DEFAULT 'seed', external_id TEXT, synced_at TEXT);

CREATE TABLE product_markets (product_id INTEGER NOT NULL REFERENCES products(id) ON DELETE CASCADE,
  market_code TEXT NOT NULL REFERENCES markets(code), PRIMARY KEY (product_id, market_code));

CREATE TABLE product_components (id INTEGER PRIMARY KEY, product_id INTEGER NOT NULL REFERENCES products(id) ON DELETE CASCADE,
  component TEXT NOT NULL, material TEXT NOT NULL, material_group TEXT, weight_g REAL, recycled_pct INTEGER);

CREATE TABLE product_images (id INTEGER PRIMARY KEY, product_id INTEGER NOT NULL REFERENCES products(id) ON DELETE CASCADE,
  file_path TEXT NOT NULL, alt TEXT, sort INTEGER);

CREATE TABLE product_checks (product_id INTEGER NOT NULL REFERENCES products(id) ON DELETE CASCADE,
  check_type TEXT NOT NULL CHECK (check_type IN ('food_contact_doc','ppwr','eudr','epr','pfas_bpa','factory_qc','independent_tests','zeus_trace')),
  status TEXT NOT NULL CHECK (status IN ('current','expiring','review_required','action_required','not_applicable')),
  document_id INTEGER REFERENCES documents(id), note TEXT, reviewed_by INTEGER REFERENCES users(id), reviewed_at TEXT,
  PRIMARY KEY (product_id, check_type));

CREATE TABLE favourites (user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  product_id INTEGER NOT NULL REFERENCES products(id), created_at TEXT NOT NULL, PRIMARY KEY (user_id, product_id));

CREATE TABLE sample_requests (id INTEGER PRIMARY KEY, ref TEXT NOT NULL UNIQUE, user_id INTEGER NOT NULL REFERENCES users(id),
  market_code TEXT NOT NULL REFERENCES markets(code), purpose TEXT, needed_by TEXT, notes TEXT,
  contact_name TEXT, company TEXT, address1 TEXT, address2 TEXT, city TEXT, postcode TEXT, country TEXT, phone TEXT,
  status TEXT NOT NULL DEFAULT 'requested', decline_reason TEXT, carrier TEXT, tracking_ref TEXT,
  dispatched_at TEXT, delivered_at TEXT, feedback_outcome TEXT, feedback_rating INTEGER, feedback_comment TEXT,
  npd_project_id INTEGER REFERENCES npd_projects(id),
  created_at TEXT, updated_at TEXT);

CREATE TABLE sample_request_items (id INTEGER PRIMARY KEY, request_id INTEGER NOT NULL REFERENCES sample_requests(id) ON DELETE CASCADE,
  product_id INTEGER NOT NULL REFERENCES products(id), qty INTEGER NOT NULL);

CREATE TABLE stock (product_id INTEGER NOT NULL REFERENCES products(id), market_code TEXT NOT NULL REFERENCES markets(code),
  location_type TEXT NOT NULL CHECK (location_type IN ('warehouse','wholesaler')), location_id INTEGER NOT NULL,
  cases INTEGER NOT NULL, weekly_usage INTEGER, updated_at TEXT NOT NULL,
  source TEXT NOT NULL DEFAULT 'seed', external_id TEXT, synced_at TEXT,
  PRIMARY KEY (product_id, market_code, location_type, location_id));

CREATE TABLE orders (id INTEGER PRIMARY KEY, ref TEXT NOT NULL UNIQUE, po_number TEXT,
  market_code TEXT NOT NULL REFERENCES markets(code), wholesaler_id INTEGER REFERENCES wholesalers(id),
  origin TEXT NOT NULL DEFAULT 'portal' CHECK (origin IN ('portal','zeus_cs')),
  status TEXT NOT NULL DEFAULT 'draft', prior_status TEXT, hold_reason TEXT, reject_reason TEXT,
  order_date TEXT, requested_date TEXT, promised_date TEXT, dispatched_date TEXT, delivered_date TEXT,
  urgent INTEGER NOT NULL DEFAULT 0, delivery_address TEXT, notes TEXT, currency TEXT DEFAULT 'EUR', value_minor INTEGER,
  on_time INTEGER, in_full INTEGER, amended INTEGER NOT NULL DEFAULT 0, amendment_ack TEXT,
  created_by INTEGER REFERENCES users(id), zeus_contact INTEGER REFERENCES users(id),
  created_at TEXT, updated_at TEXT, source TEXT NOT NULL DEFAULT 'seed', external_id TEXT, synced_at TEXT);

CREATE TABLE order_lines (id INTEGER PRIMARY KEY, order_id INTEGER NOT NULL REFERENCES orders(id) ON DELETE CASCADE,
  product_id INTEGER NOT NULL REFERENCES products(id), cases INTEGER NOT NULL, cases_confirmed INTEGER, cases_delivered INTEGER,
  price_minor INTEGER, amend_reason TEXT);

CREATE TABLE shipments (id INTEGER PRIMARY KEY, ref TEXT NOT NULL UNIQUE, origin_site_id INTEGER REFERENCES sites(id),
  dest_type TEXT CHECK (dest_type IN ('warehouse','wholesaler')), dest_id INTEGER, market_code TEXT REFERENCES markets(code),
  mode TEXT CHECK (mode IN ('sea','road','air')), carrier TEXT, container_ref TEXT, status TEXT NOT NULL DEFAULT 'booked',
  delayed INTEGER NOT NULL DEFAULT 0, delay_reason TEXT, departed TEXT, eta TEXT, eta_original TEXT, arrived TEXT,
  cases INTEGER, containers INTEGER, pallets INTEGER,
  created_at TEXT, updated_at TEXT, source TEXT NOT NULL DEFAULT 'seed', external_id TEXT, synced_at TEXT);

CREATE TABLE shipment_items (id INTEGER PRIMARY KEY, shipment_id INTEGER NOT NULL REFERENCES shipments(id) ON DELETE CASCADE,
  product_id INTEGER NOT NULL REFERENCES products(id), batch_id INTEGER REFERENCES batches(id), cases INTEGER NOT NULL);

CREATE TABLE shipment_milestones (id INTEGER PRIMARY KEY, shipment_id INTEGER NOT NULL REFERENCES shipments(id) ON DELETE CASCADE,
  code TEXT NOT NULL, planned TEXT, actual TEXT, note TEXT, sort INTEGER);

CREATE TABLE order_shipments (order_id INTEGER NOT NULL REFERENCES orders(id), shipment_id INTEGER NOT NULL REFERENCES shipments(id),
  PRIMARY KEY (order_id, shipment_id));

CREATE TABLE usage_monthly (month TEXT NOT NULL, market_code TEXT NOT NULL, product_id INTEGER NOT NULL DEFAULT 0,  -- 0 = all products
  wholesaler_id INTEGER NOT NULL DEFAULT 0, units_actual INTEGER, units_forecast INTEGER, units_prior INTEGER,
  source TEXT NOT NULL DEFAULT 'seed', external_id TEXT, synced_at TEXT,
  PRIMARY KEY (month, market_code, product_id, wholesaler_id));

CREATE TABLE metrics_monthly (month TEXT NOT NULL, market_code TEXT NOT NULL,          -- 'ALL' or a market code
  dim TEXT NOT NULL DEFAULT 'all', dim_value TEXT NOT NULL DEFAULT '',                  -- 'all' | 'zone' | 'category' | 'material_group' | 'wholesaler' | 'site'
  metric TEXT NOT NULL REFERENCES kpi_definitions(metric), value REAL NOT NULL, weight REAL,
  source TEXT NOT NULL DEFAULT 'seed', external_id TEXT, synced_at TEXT,
  PRIMARY KEY (month, market_code, dim, dim_value, metric));

CREATE TABLE site_certifications (id INTEGER PRIMARY KEY, site_id INTEGER NOT NULL REFERENCES sites(id), scheme TEXT NOT NULL,
  grade TEXT, cert_number TEXT, body TEXT, issued TEXT, expires TEXT, document_id INTEGER REFERENCES documents(id));

CREATE TABLE audits (id INTEGER PRIMARY KEY, site_id INTEGER NOT NULL REFERENCES sites(id), audit_type TEXT NOT NULL, auditor TEXT,
  audit_date TEXT, status TEXT NOT NULL DEFAULT 'scheduled' CHECK (status IN ('scheduled','completed')),
  result TEXT CHECK (result IN ('pass','pass_with_actions','fail')), score INTEGER, grade TEXT, scope TEXT,
  majors INTEGER DEFAULT 0, minors INTEGER DEFAULT 0, next_due TEXT, document_id INTEGER REFERENCES documents(id),
  created_at TEXT, updated_at TEXT);

CREATE TABLE audit_findings (id INTEGER PRIMARY KEY, audit_id INTEGER NOT NULL REFERENCES audits(id) ON DELETE CASCADE, ref TEXT,
  clause TEXT, grade TEXT CHECK (grade IN ('major','minor','observation')), description TEXT, action TEXT, owner TEXT,
  due TEXT, status TEXT NOT NULL DEFAULT 'open', closed_at TEXT);

CREATE TABLE batches (id INTEGER PRIMARY KEY, batch TEXT NOT NULL UNIQUE, product_id INTEGER NOT NULL REFERENCES products(id),
  site_id INTEGER REFERENCES sites(id), line TEXT, shift TEXT, produced TEXT, qty_cases INTEGER,
  material_lot TEXT, material_supplier TEXT, material_claim TEXT,
  inspected INTEGER, defects INTEGER, defects_ppm INTEGER, aql TEXT, defect_type TEXT,
  result TEXT NOT NULL DEFAULT 'released' CHECK (result IN ('released','on_hold','rejected')), result_reason TEXT,
  released_at TEXT, coa_document_id INTEGER REFERENCES documents(id),
  created_at TEXT, updated_at TEXT, source TEXT NOT NULL DEFAULT 'seed', external_id TEXT, synced_at TEXT);

CREATE TABLE batch_checks (id INTEGER PRIMARY KEY, batch_id INTEGER NOT NULL REFERENCES batches(id) ON DELETE CASCADE,
  check_name TEXT, spec TEXT, result TEXT, pass INTEGER);

CREATE TABLE test_types (id TEXT PRIMARY KEY, name TEXT NOT NULL, method TEXT, unit TEXT, numeric INTEGER NOT NULL DEFAULT 1,
  performance INTEGER NOT NULL DEFAULT 0, sort INTEGER);

CREATE TABLE test_requirements (category_id TEXT NOT NULL REFERENCES product_categories(id), test_type_id TEXT NOT NULL REFERENCES test_types(id),
  interval_months INTEGER NOT NULL DEFAULT 12, PRIMARY KEY (category_id, test_type_id));

CREATE TABLE tests (id INTEGER PRIMARY KEY, product_id INTEGER NOT NULL REFERENCES products(id), test_type_id TEXT NOT NULL REFERENCES test_types(id),
  method TEXT, value REAL, unit TEXT, result_text TEXT, conditions TEXT, spec_op TEXT, spec_limit REAL, spec_text TEXT,
  outcome TEXT NOT NULL CHECK (outcome IN ('pass','fail','info')), test_date TEXT NOT NULL, next_due TEXT, lab TEXT,
  independent INTEGER NOT NULL DEFAULT 0, accreditation TEXT, visible_to_customer INTEGER NOT NULL DEFAULT 1,
  series TEXT,                                   -- JSON time series, e.g. heat retention curve
  document_id INTEGER REFERENCES documents(id), notes TEXT, created_by INTEGER REFERENCES users(id),
  created_at TEXT, updated_at TEXT);

CREATE TABLE regulations (id INTEGER PRIMARY KEY, code TEXT NOT NULL UNIQUE, short_name TEXT NOT NULL, name TEXT NOT NULL,
  reference TEXT, reference_url TEXT, status TEXT NOT NULL, status_label TEXT, scope TEXT, markets TEXT,
  what_requires TEXT, what_means TEXT, how_complies TEXT, evidence_note TEXT,
  owner_id INTEGER REFERENCES users(id), reviewed_at TEXT, reviewed_by INTEGER REFERENCES users(id), sort INTEGER,
  created_at TEXT, updated_at TEXT);

CREATE TABLE regulation_milestones (id INTEGER PRIMARY KEY, regulation_id INTEGER NOT NULL REFERENCES regulations(id) ON DELETE CASCADE,
  due TEXT, due_label TEXT, title TEXT NOT NULL, description TEXT, status TEXT NOT NULL DEFAULT 'upcoming', verified INTEGER NOT NULL DEFAULT 0);

CREATE TABLE product_regulations (product_id INTEGER NOT NULL REFERENCES products(id) ON DELETE CASCADE,
  regulation_id INTEGER NOT NULL REFERENCES regulations(id), status TEXT NOT NULL
  CHECK (status IN ('compliant','not_applicable','review_required','action_required')),
  basis TEXT, document_id INTEGER REFERENCES documents(id), reviewed_by INTEGER REFERENCES users(id), reviewed_at TEXT, next_review TEXT,
  PRIMARY KEY (product_id, regulation_id));

CREATE TABLE reg_updates (id INTEGER PRIMARY KEY, regulation_id INTEGER NOT NULL REFERENCES regulations(id), title TEXT NOT NULL,
  period_label TEXT, published TEXT, effective TEXT, impact TEXT CHECK (impact IN ('high','medium','low','info')), markets TEXT,
  summary TEXT, what_changed TEXT, who_affected TEXT, zeus_assessment TEXT, customer_action TEXT, zeus_action TEXT, source_url TEXT,
  status TEXT NOT NULL DEFAULT 'draft' CHECK (status IN ('draft','published')),
  reviewed_by INTEGER REFERENCES users(id), reviewed_at TEXT, review_note TEXT, created_by INTEGER REFERENCES users(id),
  created_at TEXT, updated_at TEXT);

CREATE TABLE reg_update_products (update_id INTEGER NOT NULL REFERENCES reg_updates(id) ON DELETE CASCADE,
  product_id INTEGER NOT NULL REFERENCES products(id), PRIMARY KEY (update_id, product_id));

CREATE TABLE epr_schemes (id INTEGER PRIMARY KEY, market_code TEXT NOT NULL REFERENCES markets(code), country TEXT NOT NULL,
  scheme TEXT, registration TEXT, obligated_party TEXT, status TEXT NOT NULL, period_type TEXT, last_report TEXT, last_report_date TEXT,
  next_due TEXT, fee_basis TEXT, verified INTEGER NOT NULL DEFAULT 0);

CREATE TABLE epr_data (id INTEGER PRIMARY KEY, scheme_id INTEGER NOT NULL REFERENCES epr_schemes(id), period TEXT NOT NULL,
  material_category TEXT NOT NULL, units INTEGER, weight_kg REAL, fee_rate_minor INTEGER, fee_minor INTEGER, currency TEXT,
  source TEXT NOT NULL DEFAULT 'seed', external_id TEXT, synced_at TEXT);

CREATE TABLE initiatives (id INTEGER PRIMARY KEY, title TEXT NOT NULL, area TEXT, description TEXT, change_label TEXT, impact_label TEXT,
  tonnes_saved REAL, tco2e_saved REAL, saving_minor INTEGER, currency TEXT, status TEXT NOT NULL, delivered TEXT, target_date TEXT,
  owner_id INTEGER REFERENCES users(id), npd_project_id INTEGER REFERENCES npd_projects(id), art TEXT, products TEXT, sort INTEGER,
  created_at TEXT, updated_at TEXT);

CREATE TABLE credentials (id INTEGER PRIMARY KEY, name TEXT NOT NULL, description TEXT, status_label TEXT NOT NULL, status TEXT NOT NULL,
  icon TEXT, valid_until TEXT, document_id INTEGER REFERENCES documents(id), sort INTEGER);

CREATE TABLE price_history (id INTEGER PRIMARY KEY, product_id INTEGER NOT NULL REFERENCES products(id), market_code TEXT,
  effective TEXT NOT NULL, price_minor INTEGER NOT NULL, currency TEXT NOT NULL, change_pct REAL, reason TEXT,
  notice_id INTEGER REFERENCES price_notices(id), created_by INTEGER REFERENCES users(id), created_at TEXT NOT NULL,
  source TEXT NOT NULL DEFAULT 'seed', external_id TEXT, synced_at TEXT);

CREATE TABLE agreements (id INTEGER PRIMARY KEY, title TEXT NOT NULL, kind TEXT, scope TEXT, start_date TEXT, end_date TEXT,
  notice_days INTEGER, status TEXT NOT NULL, value_minor INTEGER, currency TEXT, terms TEXT, notes TEXT,
  document_id INTEGER REFERENCES documents(id),
  created_at TEXT, updated_at TEXT);

CREATE TABLE savings (id INTEGER PRIMARY KEY, title TEXT NOT NULL, kind TEXT, products TEXT, annual_minor INTEGER, delivered_minor INTEGER,
  currency TEXT, status TEXT NOT NULL, start_date TEXT, owner_id INTEGER REFERENCES users(id),
  initiative_id INTEGER REFERENCES initiatives(id), npd_project_id INTEGER REFERENCES npd_projects(id),
  agreed_by INTEGER REFERENCES users(id), agreed_at TEXT,
  created_at TEXT, updated_at TEXT);

CREATE TABLE price_notices (id INTEGER PRIMARY KEY, ref TEXT NOT NULL UNIQUE, title TEXT NOT NULL, reason TEXT, effective TEXT NOT NULL,
  short_notice INTEGER NOT NULL DEFAULT 0, short_notice_note TEXT, status TEXT NOT NULL DEFAULT 'draft', revision INTEGER NOT NULL DEFAULT 1,
  issued_at TEXT, acknowledged_by INTEGER REFERENCES users(id), acknowledged_at TEXT, withdrawn_reason TEXT,
  created_by INTEGER REFERENCES users(id),
  created_at TEXT, updated_at TEXT);

CREATE TABLE price_notice_lines (id INTEGER PRIMARY KEY, notice_id INTEGER NOT NULL REFERENCES price_notices(id) ON DELETE CASCADE,
  product_id INTEGER NOT NULL REFERENCES products(id), old_minor INTEGER, new_minor INTEGER NOT NULL, currency TEXT NOT NULL);

CREATE TABLE npd_projects (id INTEGER PRIMARY KEY, ref TEXT NOT NULL UNIQUE, title TEXT NOT NULL, problem TEXT, proposal TEXT,
  zone_id TEXT REFERENCES zones(id), category_id TEXT, benefits TEXT, benefit_table TEXT, markets TEXT,
  stage TEXT NOT NULL DEFAULT 'idea', prior_stage TEXT, hold_reason TEXT, hold_review TEXT, reject_reason TEXT, stage_entered TEXT,
  owner_id INTEGER REFERENCES users(id), sponsor_id INTEGER REFERENCES users(id), target_date TEXT, launched TEXT,
  tonnes_pa REAL, tco2e_pa REAL, saving_minor_pa INTEGER, product_id INTEGER REFERENCES products(id),
  created_by INTEGER REFERENCES users(id),
  created_at TEXT, updated_at TEXT);

CREATE TABLE npd_project_products (project_id INTEGER NOT NULL REFERENCES npd_projects(id) ON DELETE CASCADE,
  product_id INTEGER NOT NULL REFERENCES products(id), PRIMARY KEY (project_id, product_id));

CREATE TABLE npd_gate_templates (id INTEGER PRIMARY KEY, gate TEXT NOT NULL, item TEXT NOT NULL, owner_side TEXT NOT NULL
  CHECK (owner_side IN ('zeus','circle_k','both')), commercial INTEGER NOT NULL DEFAULT 0, sort INTEGER);

CREATE TABLE npd_gates (id INTEGER PRIMARY KEY, project_id INTEGER NOT NULL REFERENCES npd_projects(id) ON DELETE CASCADE, gate TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'open' CHECK (status IN ('open','submitted','changes_requested','passed','reset')), submitted_at TEXT, UNIQUE (project_id, gate));

CREATE TABLE npd_gate_items (id INTEGER PRIMARY KEY, gate_id INTEGER NOT NULL REFERENCES npd_gates(id) ON DELETE CASCADE, item TEXT NOT NULL,
  owner_side TEXT NOT NULL, commercial INTEGER NOT NULL DEFAULT 0, status TEXT NOT NULL DEFAULT 'open' CHECK (status IN ('open','done','na')),
  na_reason TEXT, evidence_document_id INTEGER, evidence_note TEXT, done_by INTEGER REFERENCES users(id), done_at TEXT, sort INTEGER);

CREATE TABLE npd_gate_decisions (id INTEGER PRIMARY KEY, gate_id INTEGER NOT NULL REFERENCES npd_gates(id) ON DELETE CASCADE,
  side TEXT NOT NULL CHECK (side IN ('zeus','circle_k')), decision TEXT NOT NULL CHECK (decision IN ('approve','changes','reject')),
  comment TEXT, user_id INTEGER NOT NULL REFERENCES users(id), created_at TEXT NOT NULL);

CREATE TABLE npd_trials (id INTEGER PRIMARY KEY, project_id INTEGER NOT NULL REFERENCES npd_projects(id) ON DELETE CASCADE, market_code TEXT,
  stores TEXT, start_date TEXT, end_date TEXT, result TEXT, document_id INTEGER);

CREATE TABLE complaints (id INTEGER PRIMARY KEY, ref TEXT NOT NULL UNIQUE, product_id INTEGER REFERENCES products(id), product_text TEXT,
  market_code TEXT NOT NULL REFERENCES markets(code), store TEXT, batch_code TEXT, batch_id INTEGER REFERENCES batches(id),
  order_id INTEGER REFERENCES orders(id), ctype TEXT NOT NULL, severity TEXT NOT NULL CHECK (severity IN ('critical','major','minor')),
  qty REAL, qty_unit TEXT, noticed TEXT, description TEXT NOT NULL, outcomes TEXT, stock_isolated TEXT, contact_name TEXT, contact_phone TEXT,
  status TEXT NOT NULL DEFAULT 'draft', internal INTEGER NOT NULL DEFAULT 0, shared INTEGER NOT NULL DEFAULT 0,
  raised_by INTEGER NOT NULL REFERENCES users(id), raised_at TEXT, owner_id INTEGER REFERENCES users(id),
  acknowledged_at TEXT, containment TEXT, root_cause_category TEXT, root_cause TEXT, method TEXT, analysis TEXT, conclusion TEXT,
  investigation_shared_at TEXT, capa_decision TEXT, capa_decided_by INTEGER REFERENCES users(id), capa_decided_at TEXT, capa_comment TEXT,
  effectiveness TEXT, effectiveness_date TEXT, replacement_qty TEXT, credit_ref TEXT, credit_minor INTEGER, closure_statement TEXT,
  closed_at TEXT, closure_confirmed_at TEXT, reopen_count INTEGER NOT NULL DEFAULT 0,
  due_ack TEXT, due_investigation TEXT, due_close TEXT, breached INTEGER NOT NULL DEFAULT 0,
  created_at TEXT, updated_at TEXT);

CREATE TABLE capa_actions (id INTEGER PRIMARY KEY, complaint_id INTEGER NOT NULL REFERENCES complaints(id) ON DELETE CASCADE, seq INTEGER,
  kind TEXT NOT NULL CHECK (kind IN ('correction','corrective','preventive')), description TEXT NOT NULL,
  owner_id INTEGER REFERENCES users(id), owner_text TEXT, due TEXT, status TEXT NOT NULL DEFAULT 'open'
  CHECK (status IN ('open','in_progress','done','verified','na')), na_reason TEXT, done_at TEXT, verified_at TEXT);

CREATE TABLE reports (id INTEGER PRIMARY KEY, title TEXT NOT NULL, rtype TEXT NOT NULL, period_from TEXT, period_to TEXT, period_label TEXT,
  markets TEXT, comparison TEXT, status TEXT NOT NULL DEFAULT 'draft', uploaded_document_id INTEGER REFERENCES documents(id),
  created_by INTEGER REFERENCES users(id), published_by INTEGER REFERENCES users(id), published_at TEXT, reissued_at TEXT,
  acknowledged_by INTEGER REFERENCES users(id), acknowledged_at TEXT, ack_note TEXT,
  created_at TEXT, updated_at TEXT);

CREATE TABLE report_sections (id INTEGER PRIMARY KEY, report_id INTEGER NOT NULL REFERENCES reports(id) ON DELETE CASCADE, kind TEXT NOT NULL,
  title TEXT NOT NULL, sort INTEGER, included INTEGER NOT NULL DEFAULT 1, commercial INTEGER NOT NULL DEFAULT 0,
  highlights TEXT, commentary TEXT, no_commentary INTEGER NOT NULL DEFAULT 0, data_json TEXT);

CREATE TABLE report_actions (id INTEGER PRIMARY KEY, report_id INTEGER NOT NULL REFERENCES reports(id), action TEXT NOT NULL,
  owner_id INTEGER REFERENCES users(id), owner_text TEXT, due TEXT, status TEXT NOT NULL DEFAULT 'open', done_at TEXT, created_by INTEGER);

CREATE TABLE doc_categories (id TEXT PRIMARY KEY, name TEXT NOT NULL, icon TEXT, status_group TEXT, commercial INTEGER NOT NULL DEFAULT 0, sort INTEGER);

CREATE TABLE doc_types (id TEXT PRIMARY KEY, name TEXT NOT NULL, category_id TEXT NOT NULL REFERENCES doc_categories(id),
  expires INTEGER NOT NULL DEFAULT 0, validity_months INTEGER, product_level INTEGER NOT NULL DEFAULT 1,
  approver TEXT NOT NULL DEFAULT 'zeus_qa', priority INTEGER);

CREATE TABLE documents (id INTEGER PRIMARY KEY, name TEXT NOT NULL, category_id TEXT NOT NULL REFERENCES doc_categories(id),
  type_id TEXT NOT NULL REFERENCES doc_types(id), family_id TEXT REFERENCES families(id), all_products INTEGER NOT NULL DEFAULT 0,
  markets TEXT, regulations TEXT, issuing_body TEXT, reference_no TEXT, language TEXT DEFAULT 'en', tags TEXT,
  visibility TEXT NOT NULL DEFAULT 'all' CHECK (visibility IN ('all','commercial','zeus_internal')),
  status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('draft','pending','approved','rejected','archived')),
  no_expiry INTEGER NOT NULL DEFAULT 0, current_version_id INTEGER, archive_reason TEXT,
  owner_org TEXT NOT NULL, created_by INTEGER REFERENCES users(id),
  created_at TEXT, updated_at TEXT, source TEXT NOT NULL DEFAULT 'seed', external_id TEXT, synced_at TEXT);

CREATE TABLE document_versions (id INTEGER PRIMARY KEY, document_id INTEGER NOT NULL REFERENCES documents(id) ON DELETE CASCADE,
  version TEXT NOT NULL, issue_date TEXT NOT NULL, expiry_date TEXT, change_note TEXT,
  status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','approved','rejected','superseded')), reject_reason TEXT,
  file_path TEXT NOT NULL, file_name TEXT NOT NULL, mime TEXT NOT NULL, size INTEGER NOT NULL, sha256 TEXT NOT NULL,
  uploaded_by INTEGER REFERENCES users(id), uploaded_at TEXT NOT NULL, approved_by INTEGER REFERENCES users(id), approved_at TEXT,
  UNIQUE (document_id, version));

CREATE TABLE document_products (document_id INTEGER NOT NULL REFERENCES documents(id) ON DELETE CASCADE,
  product_id INTEGER NOT NULL REFERENCES products(id), PRIMARY KEY (document_id, product_id));

CREATE TABLE document_requirements (category_id TEXT NOT NULL REFERENCES product_categories(id), type_id TEXT NOT NULL REFERENCES doc_types(id),
  applies_if TEXT, PRIMARY KEY (category_id, type_id));

CREATE TABLE document_subscriptions (id INTEGER PRIMARY KEY, user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  target TEXT NOT NULL CHECK (target IN ('document','product','category','family')), target_id TEXT NOT NULL, UNIQUE (user_id, target, target_id));

CREATE TABLE document_downloads (id INTEGER PRIMARY KEY, version_id INTEGER NOT NULL REFERENCES document_versions(id),
  user_id INTEGER NOT NULL REFERENCES users(id), created_at TEXT NOT NULL);

CREATE TABLE category_access (category_id TEXT NOT NULL REFERENCES doc_categories(id), role TEXT NOT NULL,
  level TEXT NOT NULL CHECK (level IN ('none','view','upload')), PRIMARY KEY (category_id, role));

CREATE TABLE pinned_items (id INTEGER PRIMARY KEY, place TEXT NOT NULL CHECK (place IN ('home_docs','sustainability_reports')), label TEXT NOT NULL,
  kind TEXT NOT NULL CHECK (kind IN ('document','collection','generated','report')), document_id INTEGER, query TEXT, generator TEXT, sort INTEGER);

CREATE TABLE enquiries (id INTEGER PRIMARY KEY, ref TEXT NOT NULL UNIQUE, subject TEXT NOT NULL, category TEXT NOT NULL,
  context_type TEXT, context_id TEXT, market_code TEXT, priority TEXT NOT NULL DEFAULT 'normal' CHECK (priority IN ('normal','urgent')),
  status TEXT NOT NULL DEFAULT 'open', shared INTEGER NOT NULL DEFAULT 1, created_by INTEGER NOT NULL REFERENCES users(id),
  assignee_id INTEGER REFERENCES users(id), first_response_at TEXT, due_first_response TEXT, due_resolution TEXT,
  resolved_at TEXT, closed_at TEXT, last_message_at TEXT, converted_type TEXT, converted_id TEXT,
  created_at TEXT, updated_at TEXT);

CREATE TABLE enquiry_messages (id INTEGER PRIMARY KEY, enquiry_id INTEGER NOT NULL REFERENCES enquiries(id) ON DELETE CASCADE,
  user_id INTEGER REFERENCES users(id), kind TEXT NOT NULL DEFAULT 'message' CHECK (kind IN ('message','system')),
  internal INTEGER NOT NULL DEFAULT 0, body TEXT NOT NULL, created_at TEXT NOT NULL);

CREATE TABLE enquiry_reads (enquiry_id INTEGER NOT NULL, user_id INTEGER NOT NULL, read_at TEXT NOT NULL, PRIMARY KEY (enquiry_id, user_id));

CREATE TABLE events (                 -- status history for every workflow entity (replaces complaint_events)
  id INTEGER PRIMARY KEY, entity TEXT NOT NULL, entity_id INTEGER NOT NULL, kind TEXT NOT NULL,   -- 'status' | 'edit' | 'note'
  from_status TEXT, to_status TEXT, comment TEXT, user_id INTEGER REFERENCES users(id), created_at TEXT NOT NULL);

CREATE TABLE comments (               -- threads on orders, complaints, NPD, updates, notices, report sections, savings
  id INTEGER PRIMARY KEY, entity TEXT NOT NULL, entity_id INTEGER NOT NULL, user_id INTEGER NOT NULL REFERENCES users(id),
  internal INTEGER NOT NULL DEFAULT 0, body TEXT NOT NULL, created_at TEXT NOT NULL);

CREATE TABLE attachments (            -- files that are not Document Centre documents
  id INTEGER PRIMARY KEY, entity TEXT NOT NULL, entity_id INTEGER NOT NULL, file_path TEXT NOT NULL, file_name TEXT NOT NULL,
  mime TEXT NOT NULL, size INTEGER NOT NULL, sha256 TEXT NOT NULL, uploaded_by INTEGER REFERENCES users(id), created_at TEXT NOT NULL);

CREATE TABLE followers (entity TEXT NOT NULL, entity_id INTEGER NOT NULL, user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  PRIMARY KEY (entity, entity_id, user_id));

CREATE TABLE alerts (id INTEGER PRIMARY KEY, level TEXT NOT NULL CHECK (level IN ('danger','warning','info')), pillar TEXT NOT NULL,
  title TEXT NOT NULL, detail TEXT, link TEXT, market_code TEXT, source_key TEXT UNIQUE, manual INTEGER NOT NULL DEFAULT 0,
  commercial INTEGER NOT NULL DEFAULT 0, owner_side TEXT, created_at TEXT NOT NULL, resolved_at TEXT, resolved_by INTEGER);

CREATE TABLE notifications (id INTEGER PRIMARY KEY, user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE, type TEXT NOT NULL,
  type_group TEXT NOT NULL, priority TEXT NOT NULL CHECK (priority IN ('critical','immediate','digest')), title TEXT NOT NULL, detail TEXT,
  link TEXT, entity TEXT, entity_id TEXT, dedupe_key TEXT, created_at TEXT NOT NULL, read_at TEXT, emailed_at TEXT, UNIQUE (user_id, dedupe_key));

CREATE TABLE email_outbox (id INTEGER PRIMARY KEY, to_email TEXT NOT NULL, subject TEXT NOT NULL, body_text TEXT NOT NULL, body_html TEXT,
  kind TEXT, status TEXT NOT NULL DEFAULT 'queued' CHECK (status IN ('queued','sent','failed')), attempts INTEGER NOT NULL DEFAULT 0,
  error TEXT, created_at TEXT NOT NULL, sent_at TEXT);

CREATE TABLE audit_log (id INTEGER PRIMARY KEY, user_id INTEGER, user_email TEXT, org TEXT, action TEXT NOT NULL, entity TEXT, entity_id TEXT,
  summary TEXT, before_json TEXT, after_json TEXT, ip TEXT, user_agent TEXT, request_id TEXT, created_at TEXT NOT NULL);

CREATE TABLE sync_runs (id INTEGER PRIMARY KEY, provider TEXT NOT NULL, domain TEXT NOT NULL, started_at TEXT NOT NULL, finished_at TEXT,
  status TEXT NOT NULL, rows_read INTEGER, rows_upserted INTEGER, error TEXT);

CREATE TABLE schema_migrations (version TEXT PRIMARY KEY, applied_at TEXT NOT NULL);
