-- ====================================================================
-- SafeRide CT - Supabase PostgreSQL Schema
-- Run this directly in your Supabase SQL Editor
-- ====================================================================

-- 1. FARE BENCHMARKS TABLE
CREATE TABLE IF NOT EXISTS fare_benchmarks (
    route_key TEXT PRIMARY KEY,
    label TEXT NOT NULL,
    min_zar NUMERIC NOT NULL,
    max_zar NUMERIC NOT NULL,
    created_at TIMESTAMPTZ DEFAULT NOW()
);

-- Seed Benchmarks
INSERT INTO fare_benchmarks (route_key, label, min_zar, max_zar)
VALUES
    ('ctia_city_bowl', 'CTIA Airport -> City Bowl / CBD', 250, 360),
    ('ctia_waterfront', 'CTIA Airport -> V&A Waterfront', 270, 390),
    ('ctia_sea_point', 'CTIA Airport -> Sea Point', 280, 410),
    ('ctia_camps_bay', 'CTIA Airport -> Camps Bay', 320, 460),
    ('waterfront_camps_bay', 'V&A Waterfront -> Camps Bay', 95, 150),
    ('long_st_sea_point', 'Long Street CBD -> Sea Point', 70, 120)
ON CONFLICT (route_key) DO UPDATE 
SET min_zar = EXCLUDED.min_zar, max_zar = EXCLUDED.max_zar;

-- 2. INCIDENTS TABLE
CREATE TABLE IF NOT EXISTS incidents (
    case_id TEXT PRIMARY KEY,
    category TEXT NOT NULL, -- OVERCHARGE, POS_SCAM, IMPERSONATION, PRE_RIDE_CHECK
    location_label TEXT NOT NULL,
    summary TEXT,
    quoted_fare NUMERIC DEFAULT 0,
    expected_fare NUMERIC DEFAULT 0,
    saved_zar NUMERIC DEFAULT 0,
    lat DOUBLE PRECISION DEFAULT -33.9231,
    lng DOUBLE PRECISION DEFAULT 18.4202,
    status TEXT NOT NULL DEFAULT 'LOGGED', -- LOGGED, AREA_CAUTION_ACTIVE, OFFICER-CORROBORATED, RESOLVED
    status_step INT DEFAULT 1,
    status_text TEXT,
    officer_badge TEXT,
    created_at TIMESTAMPTZ DEFAULT NOW(),
    updated_at TIMESTAMPTZ DEFAULT NOW()
);

-- Index for fast queries
CREATE INDEX IF NOT EXISTS idx_incidents_created_at ON incidents(created_at DESC);
CREATE INDEX IF NOT EXISTS idx_incidents_location ON incidents(location_label);

-- Seed initial test case
INSERT INTO incidents (case_id, category, location_label, summary, quoted_fare, expected_fare, saved_zar, lat, lng, status, status_step, status_text, created_at)
VALUES (
    'CT-100',
    'POS_SCAM',
    'CTIA Arrivals Door 4',
    'Tout quoted R1,200 by card machine to Sea Point',
    1200,
    340,
    860,
    -33.9688,
    18.5966,
    'AREA_CAUTION_ACTIVE',
    2,
    'Area Caution Active — 14 nearby arriving visitors warned',
    NOW()
) ON CONFLICT (case_id) DO NOTHING;

-- Enable Realtime (optional, for Supabase live client listeners)
ALTER PUBLICATION supabase_realtime ADD TABLE incidents;
