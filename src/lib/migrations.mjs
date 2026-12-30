/**
 * Схема базы, шаг за шагом.
 *
 * Добавлять только в конец массива: номер применённой миграции хранится в
 * самой базе (pragma user_version), пройденные шаги повторно не выполняются.
 * Править уже вышедший шаг нельзя — у вас на сервере он давно применён, и
 * правка просто не выполнится.
 *
 * Файл на чистом JavaScript, потому что его читают двое: приложение
 * (src/lib/db.ts) и консольные скрипты, которым TypeScript недоступен.
 */

import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { uniqueOrderNumber } from "./order-number.mjs";

export const MIGRATIONS = [
  /* 1 — исходная схема */ `
    CREATE TABLE settings (
      key   TEXT PRIMARY KEY,
      value TEXT NOT NULL
    );

    CREATE TABLE categories (
      id         TEXT PRIMARY KEY,
      slug       TEXT NOT NULL UNIQUE,
      name       TEXT NOT NULL,
      sort_order INTEGER NOT NULL DEFAULT 999,
      data       TEXT NOT NULL,
      updated_at INTEGER NOT NULL
    );

    CREATE TABLE products (
      id          TEXT PRIMARY KEY,
      slug        TEXT NOT NULL UNIQUE,
      category_id TEXT NOT NULL REFERENCES categories(id) ON DELETE RESTRICT,
      title       TEXT NOT NULL,
      brand       TEXT NOT NULL DEFAULT '',
      price       REAL NOT NULL,
      in_stock    INTEGER NOT NULL DEFAULT 1,
      featured    INTEGER NOT NULL DEFAULT 0,
      sort_order  INTEGER NOT NULL DEFAULT 0,
      data        TEXT NOT NULL,
      updated_at  INTEGER NOT NULL
    );

    CREATE INDEX products_by_category ON products(category_id, sort_order, id);

    -- Манифест обработанных фотографий: то, что раньше лежало в
    -- src/generated/images.json. Ключ — путь, который админка пишет в товар.
    CREATE TABLE images (
      path       TEXT PRIMARY KEY,
      w          INTEGER NOT NULL,
      h          INTEGER NOT NULL,
      blur       TEXT NOT NULL,
      sources    TEXT NOT NULL,
      fallback   TEXT NOT NULL,
      bytes      INTEGER NOT NULL DEFAULT 0,
      created_at INTEGER NOT NULL
    );

    CREATE TABLE orders (
      id            INTEGER PRIMARY KEY AUTOINCREMENT,
      created_at    INTEGER NOT NULL,
      status        TEXT NOT NULL DEFAULT 'new',
      name          TEXT NOT NULL,
      phone         TEXT NOT NULL,
      phone_digits  TEXT NOT NULL,
      comment       TEXT NOT NULL DEFAULT '',
      delivery_id   TEXT NOT NULL DEFAULT '',
      delivery_name TEXT NOT NULL DEFAULT '',
      address       TEXT NOT NULL DEFAULT '',
      delivery_cost REAL NOT NULL DEFAULT 0,
      subtotal      REAL NOT NULL,
      total         REAL NOT NULL,
      currency      TEXT NOT NULL DEFAULT 'BYN',
      items         TEXT NOT NULL,
      notes         TEXT NOT NULL DEFAULT '[]',
      ip            TEXT NOT NULL DEFAULT '',
      referer       TEXT NOT NULL DEFAULT '',
      telegram_sent INTEGER NOT NULL DEFAULT 0,
      admin_note    TEXT NOT NULL DEFAULT ''
    );

    CREATE INDEX orders_by_date ON orders(created_at DESC);
    CREATE INDEX orders_by_phone ON orders(phone_digits);

    CREATE TABLE users (
      id            INTEGER PRIMARY KEY AUTOINCREMENT,
      login         TEXT NOT NULL UNIQUE,
      password_hash TEXT NOT NULL,
      created_at    INTEGER NOT NULL,
      last_login_at INTEGER
    );

    -- В базе лежит хеш токена, а не сам токен. Утечка дампа базы не даёт
    -- возможности зайти в админку под чужой сессией.
    CREATE TABLE sessions (
      token_hash TEXT PRIMARY KEY,
      user_id    INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      created_at INTEGER NOT NULL,
      expires_at INTEGER NOT NULL,
      user_agent TEXT NOT NULL DEFAULT ''
    );

    CREATE INDEX sessions_by_expiry ON sessions(expires_at);
  `,

  /* 2 — подразделы */ `
    -- Родитель раздела. NULL — раздел верхнего уровня.
    -- ON DELETE RESTRICT: раздел с подразделами так просто не удалить,
    -- сначала надо решить судьбу детей. Этим занимается store.ts.
    ALTER TABLE categories
      ADD COLUMN parent_id TEXT REFERENCES categories(id) ON DELETE RESTRICT;

    CREATE INDEX categories_by_parent ON categories(parent_id, sort_order, name);
  `,

  /* 3 — переадресация со старых адресов */ `
    -- Адрес страницы можно поменять: название товара или раздела иногда
    -- меняется так, что прежний slug начинает врать. Проблема в том, что
    -- старый адрес уже в поиске, в закладках и в чужих ссылках — просто
    -- отдать по нему 404 значит потерять и позиции, и живых людей.
    --
    -- Поэтому при смене адреса сюда ложится строчка «откуда → куда», и
    -- страница по старому адресу отвечает постоянной переадресацией.
    -- Записей тут по одной на переименование, то есть единицы.
    CREATE TABLE redirects (
      from_path  TEXT PRIMARY KEY,
      to_path    TEXT NOT NULL,
      created_at INTEGER NOT NULL
    );
  `,

  /* 4 — подбор по автомобилю */ `
    -- Справочник марок, моделей и поколений. Заливается один раз из
    -- data/cars-catalog.json (npm run import-cars) и дальше только читается:
    -- владелец магазина его не правит, он правит привязки товаров.
    --
    -- id везде внешний, из донора справочника. Так повторный импорт
    -- обновляет строки на месте и не рвёт привязки товаров.
    CREATE TABLE car_marks (
      id         TEXT PRIMARY KEY,
      slug       TEXT NOT NULL UNIQUE,
      name       TEXT NOT NULL,
      year_from  INTEGER,
      year_to    INTEGER,
      -- Путь картинки в таблице images. Пусто — иконку ещё не забирали:
      -- логотипы и фото тянутся по требованию, когда марку впервые
      -- привязали к товару, а не все девять тысяч разом.
      logo       TEXT NOT NULL DEFAULT '',
      logo_src   TEXT NOT NULL DEFAULT ''
    );

    CREATE TABLE car_models (
      id        TEXT PRIMARY KEY,
      mark_id   TEXT NOT NULL REFERENCES car_marks(id) ON DELETE CASCADE,
      slug      TEXT NOT NULL,
      name      TEXT NOT NULL,
      year_from INTEGER,
      year_to   INTEGER
    );

    CREATE UNIQUE INDEX car_models_slug ON car_models(mark_id, slug);
    CREATE INDEX car_models_by_mark ON car_models(mark_id, name);

    CREATE TABLE car_generations (
      id        TEXT PRIMARY KEY,
      model_id  TEXT NOT NULL REFERENCES car_models(id) ON DELETE CASCADE,
      slug      TEXT NOT NULL,
      name      TEXT NOT NULL,
      year_from INTEGER,
      year_to   INTEGER,
      photo     TEXT NOT NULL DEFAULT '',
      photo_src TEXT NOT NULL DEFAULT ''
    );

    CREATE UNIQUE INDEX car_generations_slug ON car_generations(model_id, slug);
    CREATE INDEX car_generations_by_model ON car_generations(model_id, year_from DESC);

    -- Товар подходит к поколению автомобиля. Связь многие-ко-многим: одна
    -- лампа встаёт в десяток машин, в одну машину идёт десяток товаров.
    --
    -- ON DELETE CASCADE с обеих сторон: удалили товар — привязки не нужны,
    -- пропало поколение из справочника — привязка вела бы в никуда, а по
    -- ней строятся страницы подбора.
    CREATE TABLE product_cars (
      product_id    TEXT NOT NULL REFERENCES products(id) ON DELETE CASCADE,
      generation_id TEXT NOT NULL REFERENCES car_generations(id) ON DELETE CASCADE,
      PRIMARY KEY (product_id, generation_id)
    );

    CREATE INDEX product_cars_by_generation ON product_cars(generation_id);
  `,

  /* 5 — одно описание товара вместо короткого и полного */ `
    UPDATE products
       SET data = json_set(data, '$.description',
             CASE
               WHEN COALESCE(json_extract(data, '$.description'), '') = ''
                 THEN json_extract(data, '$.excerpt')
               WHEN instr(json_extract(data, '$.description'),
                          json_extract(data, '$.excerpt')) = 1
                 THEN json_extract(data, '$.description')
               ELSE json_extract(data, '$.excerpt') || char(10) || char(10) ||
                    json_extract(data, '$.description')
             END)
     WHERE COALESCE(json_extract(data, '$.excerpt'), '') <> '';

    UPDATE products
       SET data = json_remove(data, '$.excerpt', '$.tags')
     WHERE json_extract(data, '$.excerpt') IS NOT NULL
        OR json_extract(data, '$.tags') IS NOT NULL;
  `,

  /* 6 — свои марки, модели и поколения в справочнике */ `
    ALTER TABLE car_marks       ADD COLUMN manual INTEGER NOT NULL DEFAULT 0;
    ALTER TABLE car_models      ADD COLUMN manual INTEGER NOT NULL DEFAULT 0;
    ALTER TABLE car_generations ADD COLUMN manual INTEGER NOT NULL DEFAULT 0;
  `,

  /* 7 — почта покупателя и согласие на обработку персональных данных */ `
    ALTER TABLE orders ADD COLUMN email      TEXT NOT NULL DEFAULT '';
    ALTER TABLE orders ADD COLUMN consent_at INTEGER;
  `,

  /* 8 — журнал запросов к нейросети */ `
    CREATE TABLE ai_requests (
      id             INTEGER PRIMARY KEY AUTOINCREMENT,
      created_at     INTEGER NOT NULL,
      task           TEXT NOT NULL,
      model          TEXT NOT NULL DEFAULT '',
      provider       TEXT NOT NULL DEFAULT '',
      duration_ms    INTEGER NOT NULL,
      first_token_ms INTEGER,
      tokens_in      INTEGER,
      tokens_out     INTEGER,
      cost           REAL,
      ok             INTEGER NOT NULL,
      error          TEXT NOT NULL DEFAULT ''
    );

    CREATE INDEX ai_requests_by_time ON ai_requests(created_at);
  `,

  /* 9 — временный импорт переходных рамок с vdf-light.ru */ `
    CREATE TABLE vdf_categories (
      slug      TEXT PRIMARY KEY,
      done      INTEGER NOT NULL DEFAULT 0,
      truncated INTEGER NOT NULL DEFAULT 0
    );

    CREATE TABLE vdf_frames (
      url            TEXT PRIMARY KEY,
      article        TEXT NOT NULL DEFAULT '',
      model_frame    TEXT NOT NULL DEFAULT '',
      frame_type     TEXT NOT NULL DEFAULT '',
      name           TEXT NOT NULL DEFAULT '',
      cars           TEXT NOT NULL DEFAULT '[]',
      generation_ids TEXT NOT NULL DEFAULT '[]',
      unmatched      TEXT NOT NULL DEFAULT '[]',
      review         TEXT NOT NULL DEFAULT '[]',
      details        TEXT NOT NULL DEFAULT '{}',
      status         TEXT NOT NULL DEFAULT 'new',
      product_id     TEXT,
      error          TEXT NOT NULL DEFAULT '',
      updated_at     INTEGER NOT NULL
    );

    CREATE INDEX vdf_frames_by_status ON vdf_frames(status);
  `,

  /* 10 — общие цены и остатки по типу переходной рамки */ `
    CREATE TABLE frame_types (
      category_id     TEXT NOT NULL,
      type            TEXT NOT NULL,
      cost_price      REAL,
      price           REAL,
      wholesale_price REAL,
      stock_qty       INTEGER,
      in_stock        INTEGER NOT NULL DEFAULT 0,
      updated_at      INTEGER NOT NULL,
      PRIMARY KEY (category_id, type)
    );
  `,

  /* 11 — покупатели: вход по SMS, оптовики */ `
    CREATE TABLE customers (
      id               INTEGER PRIMARY KEY AUTOINCREMENT,
      phone            TEXT NOT NULL UNIQUE,
      name             TEXT NOT NULL,
      kind             TEXT NOT NULL DEFAULT 'retail',
      address          TEXT NOT NULL DEFAULT '',
      wholesale_status TEXT NOT NULL DEFAULT 'none',
      consent_at       INTEGER NOT NULL,
      created_at       INTEGER NOT NULL,
      last_login_at    INTEGER,
      reviewed_at      INTEGER,
      admin_note       TEXT NOT NULL DEFAULT ''
    );

    CREATE INDEX customers_by_wholesale ON customers(wholesale_status, created_at DESC);

    CREATE TABLE customer_sessions (
      token_hash  TEXT PRIMARY KEY,
      customer_id INTEGER NOT NULL REFERENCES customers(id) ON DELETE CASCADE,
      created_at  INTEGER NOT NULL,
      expires_at  INTEGER NOT NULL
    );

    CREATE INDEX customer_sessions_by_expiry ON customer_sessions(expires_at);

    CREATE TABLE sms_codes (
      id         INTEGER PRIMARY KEY AUTOINCREMENT,
      phone      TEXT NOT NULL,
      purpose    TEXT NOT NULL,
      code_hash  TEXT NOT NULL,
      payload    TEXT NOT NULL DEFAULT '{}',
      ip         TEXT NOT NULL DEFAULT '',
      attempts   INTEGER NOT NULL DEFAULT 0,
      used       INTEGER NOT NULL DEFAULT 0,
      sent       INTEGER NOT NULL DEFAULT 0,
      error      TEXT NOT NULL DEFAULT '',
      created_at INTEGER NOT NULL,
      expires_at INTEGER NOT NULL
    );

    CREATE INDEX sms_codes_by_phone ON sms_codes(phone, created_at DESC);
    CREATE INDEX sms_codes_by_ip ON sms_codes(ip, created_at DESC);

    ALTER TABLE orders ADD COLUMN customer_id INTEGER;
    ALTER TABLE orders ADD COLUMN wholesale INTEGER NOT NULL DEFAULT 0;
  `,

  `
    ALTER TABLE orders ADD COLUMN stock_moves TEXT;

    UPDATE products
       SET in_stock = CASE WHEN COALESCE(json_extract(data, '$.stockQty'), 0) > 0 THEN 1 ELSE 0 END,
           data = json_set(data, '$.inStock', json(
             CASE WHEN COALESCE(json_extract(data, '$.stockQty'), 0) > 0 THEN 'true' ELSE 'false' END
           ));

    UPDATE frame_types
       SET in_stock = CASE WHEN COALESCE(stock_qty, 0) > 0 THEN 1 ELSE 0 END;
  `,

  `
    UPDATE products
       SET data = json_remove(
             json_set(data, '$.costSource', json_object(
               'amount', json_extract(data, '$.costUsd'),
               'currency', 'USD'
             )),
             '$.costUsd'
           )
     WHERE COALESCE(json_extract(data, '$.costUsd'), 0) > 0;

    UPDATE products
       SET data = json_remove(data, '$.costUsd')
     WHERE json_extract(data, '$.costUsd') IS NOT NULL;

    ALTER TABLE frame_types ADD COLUMN price_source TEXT;
    ALTER TABLE frame_types ADD COLUMN cost_source TEXT;
    ALTER TABLE frame_types ADD COLUMN wholesale_source TEXT;
  `,

  `
    CREATE TABLE vdf_exports (
      id         INTEGER PRIMARY KEY AUTOINCREMENT,
      title      TEXT NOT NULL,
      created_at INTEGER NOT NULL,
      total      INTEGER NOT NULL DEFAULT 0
    );

    CREATE TABLE vdf_export_sources (
      export_id INTEGER NOT NULL REFERENCES vdf_exports(id) ON DELETE CASCADE,
      slug      TEXT NOT NULL,
      name      TEXT NOT NULL,
      next_url  TEXT,
      done      INTEGER NOT NULL DEFAULT 0,
      PRIMARY KEY (export_id, slug)
    );

    CREATE TABLE vdf_export_items (
      export_id INTEGER NOT NULL REFERENCES vdf_exports(id) ON DELETE CASCADE,
      url       TEXT NOT NULL,
      position  INTEGER NOT NULL,
      listed    TEXT NOT NULL,
      card      TEXT,
      status    TEXT NOT NULL DEFAULT 'new',
      error     TEXT NOT NULL DEFAULT '',
      PRIMARY KEY (export_id, url)
    );

    CREATE INDEX vdf_export_items_by_status ON vdf_export_items(export_id, status, position);

    CREATE TABLE vdf_imports (
      id          INTEGER PRIMARY KEY AUTOINCREMENT,
      file_name   TEXT NOT NULL,
      created_at  INTEGER NOT NULL,
      category_id TEXT NOT NULL,
      unit        TEXT NOT NULL,
      photos      INTEGER NOT NULL DEFAULT 1,
      faq         INTEGER NOT NULL DEFAULT 1
    );

    CREATE TABLE vdf_import_items (
      import_id  INTEGER NOT NULL REFERENCES vdf_imports(id) ON DELETE CASCADE,
      position   INTEGER NOT NULL,
      title      TEXT NOT NULL,
      rows       TEXT NOT NULL,
      status     TEXT NOT NULL DEFAULT 'queued',
      product_id TEXT,
      message    TEXT NOT NULL DEFAULT '',
      updated_at INTEGER NOT NULL DEFAULT 0,
      PRIMARY KEY (import_id, position)
    );

    CREATE INDEX vdf_import_items_by_status ON vdf_import_items(import_id, status, position);
  `,

  `
    CREATE TABLE car_front_photos (
      generation_id TEXT PRIMARY KEY REFERENCES car_generations(id) ON DELETE CASCADE,
      image         TEXT NOT NULL,
      title         TEXT NOT NULL DEFAULT '',
      author        TEXT NOT NULL DEFAULT '',
      license       TEXT NOT NULL DEFAULT '',
      license_url   TEXT NOT NULL DEFAULT '',
      source_url    TEXT NOT NULL DEFAULT '',
      created_at    INTEGER NOT NULL
    );
  `,

  `
    DROP TABLE IF EXISTS vdf_frames;
  `,

  `
    ALTER TABLE car_front_photos ADD COLUMN origin TEXT NOT NULL DEFAULT 'upload';
    UPDATE car_front_photos SET origin = 'wikimedia'
     WHERE source_url LIKE 'https://commons.wikimedia.org/%';
  `,

  `
    CREATE TABLE articles (
      id           INTEGER PRIMARY KEY AUTOINCREMENT,
      slug         TEXT NOT NULL UNIQUE,
      title        TEXT NOT NULL,
      status       TEXT NOT NULL DEFAULT 'draft',
      data         TEXT NOT NULL,
      created_at   INTEGER NOT NULL,
      updated_at   INTEGER NOT NULL,
      published_at INTEGER
    );

    CREATE INDEX articles_by_status ON articles(status, published_at);
  `,

  `
    ALTER TABLE frame_types ADD COLUMN name TEXT NOT NULL DEFAULT '';
    ALTER TABLE frame_types ADD COLUMN suffix TEXT;
    ALTER TABLE frame_types ADD COLUMN frame_image BLOB;
    ALTER TABLE frame_types ADD COLUMN composer TEXT;

    CREATE TABLE frame_renders (
      product_id TEXT PRIMARY KEY REFERENCES products(id) ON DELETE CASCADE ON UPDATE CASCADE,
      image      TEXT NOT NULL,
      created_at INTEGER NOT NULL
    );

    CREATE TABLE vdf_articles (
      product_id TEXT PRIMARY KEY REFERENCES products(id) ON DELETE CASCADE ON UPDATE CASCADE,
      article    TEXT NOT NULL
    );

    CREATE INDEX vdf_articles_by_article ON vdf_articles(article);
  `,

  `
    ALTER TABLE frame_types ADD COLUMN storage_code TEXT;
  `,

  `
    ALTER TABLE frame_types ADD COLUMN brief TEXT NOT NULL DEFAULT '';
    ALTER TABLE frame_types ADD COLUMN specs TEXT NOT NULL DEFAULT '[]';
    ALTER TABLE frame_types ADD COLUMN title_template TEXT NOT NULL DEFAULT '';
  `,

  `
    CREATE TABLE frame_type_products (
      product_id  TEXT PRIMARY KEY REFERENCES products(id) ON DELETE CASCADE ON UPDATE CASCADE,
      category_id TEXT NOT NULL,
      type        TEXT NOT NULL
    );

    CREATE INDEX frame_type_products_by_type ON frame_type_products(category_id, type);

    UPDATE categories SET data = json_set(data, '$.frameTypes', json('true'))
     WHERE name LIKE '%рамк%'
       AND COALESCE(json_extract(data, '$.carFitment'), 0) = 1
       AND NOT EXISTS (SELECT 1 FROM categories k WHERE k.parent_id = categories.id);
  `,

  `
    CREATE TABLE frame_type_cars (
      category_id   TEXT NOT NULL,
      type          TEXT NOT NULL,
      generation_id TEXT NOT NULL REFERENCES car_generations(id) ON DELETE CASCADE ON UPDATE CASCADE,
      PRIMARY KEY (category_id, type, generation_id)
    );
  `,

  `
    ALTER TABLE customers ADD COLUMN staff INTEGER NOT NULL DEFAULT 0;
    ALTER TABLE orders ADD COLUMN staff INTEGER NOT NULL DEFAULT 0;
  `,

  `
    CREATE TABLE product_copy (
      product_id TEXT PRIMARY KEY,
      standard   TEXT NOT NULL,
      score      INTEGER NOT NULL,
      reviews    INTEGER NOT NULL,
      notes      TEXT NOT NULL DEFAULT '[]',
      at         INTEGER NOT NULL
    );
  `,

  `
    CREATE TABLE service_requests (
      id            INTEGER PRIMARY KEY AUTOINCREMENT,
      created_at    INTEGER NOT NULL,
      name          TEXT NOT NULL,
      phone         TEXT NOT NULL,
      car           TEXT NOT NULL DEFAULT '',
      comment       TEXT NOT NULL DEFAULT '',
      product_id    TEXT,
      product_title TEXT NOT NULL DEFAULT '',
      product_url   TEXT NOT NULL DEFAULT '',
      ip            TEXT NOT NULL DEFAULT '',
      telegram_sent INTEGER NOT NULL DEFAULT 0,
      done          INTEGER NOT NULL DEFAULT 0
    );

    CREATE INDEX service_requests_by_date ON service_requests(created_at DESC);
  `,

  composeStorageSkus,

  `
    CREATE TABLE frame_types_reordered (
      category_id      TEXT NOT NULL,
      type             TEXT NOT NULL,
      cost_price       REAL,
      price            REAL,
      wholesale_price  REAL,
      stock_qty        INTEGER,
      in_stock         INTEGER NOT NULL DEFAULT 0,
      updated_at       INTEGER NOT NULL,
      price_source     TEXT,
      cost_source      TEXT,
      wholesale_source TEXT,
      name             TEXT NOT NULL DEFAULT '',
      suffix           TEXT,
      composer         TEXT,
      storage_code     TEXT,
      brief            TEXT NOT NULL DEFAULT '',
      specs            TEXT NOT NULL DEFAULT '[]',
      title_template   TEXT NOT NULL DEFAULT '',
      frame_image      BLOB,
      PRIMARY KEY (category_id, type)
    );

    INSERT INTO frame_types_reordered (
      category_id, type, cost_price, price, wholesale_price, stock_qty, in_stock, updated_at,
      price_source, cost_source, wholesale_source, name, suffix, composer, storage_code, brief,
      specs, title_template, frame_image
    )
    SELECT
      category_id, type, cost_price, price, wholesale_price, stock_qty, in_stock, updated_at,
      price_source, cost_source, wholesale_source, name, suffix, composer, storage_code, brief,
      specs, title_template, frame_image
    FROM frame_types;

    DROP TABLE frame_types;
    ALTER TABLE frame_types_reordered RENAME TO frame_types;
  `,
  `
    CREATE TABLE crm_outbox (
      order_id INTEGER PRIMARY KEY,
      queued_at INTEGER NOT NULL,
      completed_at INTEGER,
      attempts INTEGER NOT NULL DEFAULT 0,
      last_error TEXT
    );
    ALTER TABLE orders ADD COLUMN crm_sent_at INTEGER;
  `,
  `
    CREATE TABLE crm_payments (
      order_id      INTEGER PRIMARY KEY,
      employee_name TEXT NOT NULL,
      amount        REAL NOT NULL,
      paid_at       INTEGER NOT NULL,
      person        TEXT NOT NULL DEFAULT ''
    );
    CREATE INDEX crm_payments_by_date ON crm_payments(paid_at);

    CREATE TABLE crm_cancellations (
      order_id     INTEGER PRIMARY KEY,
      cancelled_at INTEGER NOT NULL,
      person       TEXT NOT NULL DEFAULT '',
      reason       TEXT NOT NULL DEFAULT ''
    );

    CREATE TABLE ledger_writeoffs (
      id          INTEGER PRIMARY KEY AUTOINCREMENT,
      date        INTEGER NOT NULL,
      description TEXT NOT NULL,
      amount      REAL NOT NULL,
      person      TEXT NOT NULL,
      created_at  INTEGER NOT NULL
    );
    CREATE INDEX ledger_writeoffs_by_date ON ledger_writeoffs(date);

    CREATE TABLE crm_pull (
      id     INTEGER PRIMARY KEY CHECK (id = 1),
      at     INTEGER NOT NULL,
      ok_at  INTEGER,
      error  TEXT
    );
  `,
  `
    UPDATE customers SET wholesale_status = 'none', kind = 'retail'
     WHERE staff = 1 AND (wholesale_status != 'none' OR kind != 'retail');
  `,
  `
    ALTER TABLE products ADD COLUMN created_at INTEGER;
    UPDATE products SET created_at = rowid;
    CREATE INDEX products_by_created ON products(created_at DESC);

    CREATE TRIGGER products_created_at AFTER INSERT ON products
      WHEN NEW.created_at IS NULL
    BEGIN
      UPDATE products
         SET created_at = CAST((julianday('now') - 2440587.5) * 86400000 AS INTEGER)
       WHERE rowid = NEW.rowid;
    END;

    CREATE TABLE product_views (
      product_id TEXT NOT NULL REFERENCES products(id) ON DELETE CASCADE ON UPDATE CASCADE,
      day        TEXT NOT NULL,
      views      INTEGER NOT NULL DEFAULT 0,
      PRIMARY KEY (product_id, day)
    );
    CREATE INDEX product_views_by_day ON product_views(day);
  `,
  `
    CREATE TABLE seo_snapshots (
      id         INTEGER PRIMARY KEY AUTOINCREMENT,
      kind       TEXT NOT NULL,
      created_at INTEGER NOT NULL,
      data       TEXT NOT NULL
    );
    CREATE INDEX seo_snapshots_by_kind ON seo_snapshots(kind, created_at DESC);
  `,
  `
    CREATE TABLE car_texts (
      category_id TEXT NOT NULL,
      model_id    TEXT NOT NULL REFERENCES car_models(id) ON DELETE CASCADE,
      text        TEXT NOT NULL,
      updated_at  INTEGER NOT NULL,
      PRIMARY KEY (category_id, model_id)
    );
  `,
  `
    ALTER TABLE ledger_writeoffs ADD COLUMN kind TEXT NOT NULL DEFAULT 'out';
  `,
  `
    CREATE TABLE crm_payments_split (
      id            INTEGER PRIMARY KEY AUTOINCREMENT,
      order_id      INTEGER NOT NULL,
      employee_name TEXT NOT NULL,
      amount        REAL NOT NULL,
      paid_at       INTEGER NOT NULL,
      person        TEXT NOT NULL DEFAULT '',
      remaining     REAL NOT NULL DEFAULT 0
    );
    INSERT INTO crm_payments_split (order_id, employee_name, amount, paid_at, person)
      SELECT order_id, employee_name, amount, paid_at, person FROM crm_payments;
    DROP TABLE crm_payments;
    ALTER TABLE crm_payments_split RENAME TO crm_payments;
    CREATE INDEX crm_payments_by_date ON crm_payments(paid_at);
    CREATE INDEX crm_payments_by_order ON crm_payments(order_id);
  `,
  `
    ALTER TABLE orders ADD COLUMN edited_at INTEGER;
    ALTER TABLE orders ADD COLUMN review_sms_at INTEGER;
  `,
  `
    ALTER TABLE orders ADD COLUMN total_manual INTEGER NOT NULL DEFAULT 0;
  `,
  weightFromSpecs,
  `
    CREATE TABLE rate_hits (
      key TEXT NOT NULL,
      at  INTEGER NOT NULL
    );
    CREATE INDEX rate_hits_by_key ON rate_hits(key, at);
    CREATE INDEX rate_hits_by_time ON rate_hits(at);
  `,
  frameImagesToFiles,
  `
    CREATE TABLE image_unused_since (
      path  TEXT PRIMARY KEY,
      since INTEGER NOT NULL
    );
  `,
  `
    ALTER TABLE orders ADD COLUMN ready_sms_at INTEGER;
  `,
  `
    DROP TABLE product_copy;
  `,
  `
    ALTER TABLE frame_types ADD COLUMN weight REAL;
    UPDATE frame_types SET weight = (
      SELECT json_extract(p.data, '$.weight') AS weight
        FROM frame_type_products f
        JOIN products p ON p.id = f.product_id AND p.category_id = f.category_id
       WHERE f.category_id = frame_types.category_id AND f.type = frame_types.type
         AND json_extract(p.data, '$.weight') > 0
       GROUP BY weight
       ORDER BY count(*) DESC
       LIMIT 1
    );
  `,
  `
    UPDATE settings SET value = json_remove(value, '$.viber') WHERE key = 'site';
  `,
  `
    ALTER TABLE customers ADD COLUMN seller INTEGER NOT NULL DEFAULT 0;
  `,
  `
    ALTER TABLE customers ADD COLUMN cookie_consent TEXT NOT NULL DEFAULT '';
    ALTER TABLE orders ADD COLUMN seller_id INTEGER;
    CREATE INDEX orders_by_customer ON orders(customer_id);
    CREATE TABLE waitlist (
      id            INTEGER PRIMARY KEY AUTOINCREMENT,
      created_at    INTEGER NOT NULL,
      customer_id   INTEGER REFERENCES customers(id) ON DELETE SET NULL,
      name          TEXT NOT NULL DEFAULT '',
      phone         TEXT NOT NULL DEFAULT '',
      product_id    TEXT,
      product_title TEXT NOT NULL,
      qty           INTEGER NOT NULL DEFAULT 1,
      note          TEXT NOT NULL DEFAULT '',
      status        TEXT NOT NULL DEFAULT 'waiting',
      closed_at     INTEGER
    );
    CREATE INDEX waitlist_by_status ON waitlist(status, created_at DESC);
  `,
  `
    CREATE TABLE ai_bot_hits (
      day  TEXT NOT NULL,
      bot  TEXT NOT NULL,
      path TEXT NOT NULL,
      hits INTEGER NOT NULL,
      PRIMARY KEY (day, bot, path)
    );
    CREATE TABLE ai_questions (
      day         TEXT PRIMARY KEY,
      snapshot_id INTEGER NOT NULL,
      data        TEXT NOT NULL
    );
    CREATE TABLE ai_checks (
      id        INTEGER PRIMARY KEY AUTOINCREMENT,
      run       TEXT NOT NULL,
      ts        INTEGER NOT NULL,
      engine    TEXT NOT NULL,
      query     TEXT NOT NULL,
      mentioned INTEGER NOT NULL DEFAULT 0,
      linked    INTEGER NOT NULL DEFAULT 0,
      cited_url TEXT NOT NULL DEFAULT '',
      rank      INTEGER,
      sources   TEXT NOT NULL DEFAULT '[]',
      answer    TEXT NOT NULL DEFAULT '',
      error     TEXT NOT NULL DEFAULT '',
      manual    INTEGER NOT NULL DEFAULT 0,
      UNIQUE (run, engine, query)
    );
  `,  `
    ALTER TABLE ledger_writeoffs ADD COLUMN category TEXT NOT NULL DEFAULT '';
    ALTER TABLE orders ADD COLUMN rs_at INTEGER;
    CREATE INDEX orders_by_rs ON orders(rs_at) WHERE rs_at IS NOT NULL;

    CREATE TABLE expense_categories (
      id         INTEGER PRIMARY KEY AUTOINCREMENT,
      name       TEXT NOT NULL UNIQUE COLLATE NOCASE,
      sort_order INTEGER
    );
    INSERT INTO expense_categories (name, sort_order) VALUES
      ('Расходники', 0), ('Поставщики', 1), ('Еда в офис', 2), ('Аренда', 3),
      ('Коммунальные услуги', 4), ('Реклама', 5), ('Инструмент и оборудование', 6),
      ('Хозтовары', 7), ('Налоги и сборы', 8), ('Связь и интернет', 9),
      ('Транспорт', 10), ('Прочее', 11);

    CREATE TABLE debts (
      id               INTEGER PRIMARY KEY AUTOINCREMENT,
      description      TEXT NOT NULL,
      currency         TEXT NOT NULL DEFAULT 'BYN',
      initial_amount   REAL NOT NULL,
      remaining_amount REAL NOT NULL,
      direction        TEXT NOT NULL,
      status           TEXT NOT NULL DEFAULT 'active',
      category         TEXT NOT NULL DEFAULT '',
      created_at       INTEGER NOT NULL,
      settled_at       INTEGER
    );
    CREATE INDEX debts_by_status ON debts(status, created_at DESC);

    CREATE TABLE debt_payments (
      id            INTEGER PRIMARY KEY AUTOINCREMENT,
      debt_id       INTEGER NOT NULL REFERENCES debts(id) ON DELETE CASCADE,
      amount        REAL NOT NULL,
      paid_currency TEXT NOT NULL DEFAULT 'BYN',
      paid_amount   REAL NOT NULL,
      rate          REAL,
      paid_at       INTEGER NOT NULL,
      entry_id      INTEGER UNIQUE REFERENCES ledger_writeoffs(id) ON DELETE SET NULL
    );
    CREATE INDEX debt_payments_by_debt ON debt_payments(debt_id, paid_at);
  `,  `
    ALTER TABLE debt_payments ADD COLUMN capital_entry_id INTEGER REFERENCES ledger_writeoffs(id) ON DELETE SET NULL;
    CREATE UNIQUE INDEX debt_payments_by_capital_entry ON debt_payments(capital_entry_id);
    CREATE TABLE crm_capital_outbox (
      ref        TEXT PRIMARY KEY,
      payload    TEXT,
      queued_at  INTEGER NOT NULL,
      attempts   INTEGER NOT NULL DEFAULT 0,
      last_error TEXT
    );
  `,
  `
    CREATE TABLE business_posts (
      id         INTEGER PRIMARY KEY AUTOINCREMENT,
      publish_at INTEGER NOT NULL,
      title      TEXT NOT NULL,
      body       TEXT NOT NULL,
      image_url  TEXT NOT NULL DEFAULT '',
      link_url   TEXT NOT NULL DEFAULT '',
      created_at INTEGER NOT NULL,
      sent_at    INTEGER,
      attempts   INTEGER NOT NULL DEFAULT 0,
      last_error TEXT
    );
    CREATE INDEX business_posts_by_time ON business_posts(publish_at);
  `,
  `
    ALTER TABLE customers ADD COLUMN wholesale_tier TEXT NOT NULL DEFAULT 'base';
    ALTER TABLE orders ADD COLUMN wholesale_tier TEXT NOT NULL DEFAULT 'base';
  `,
  `
    ALTER TABLE orders ADD COLUMN done_at INTEGER;
    CREATE INDEX orders_by_done ON orders(done_at) WHERE done_at IS NOT NULL;
  `,
  derivePairStock,
  deriveSideWeights,
  `
    ALTER TABLE orders ADD COLUMN source TEXT;
  `,
  trackOutOfStockSince,
  addOrderNumbers,
  `
    CREATE TABLE product_twins (
      product_id TEXT PRIMARY KEY REFERENCES products(id) ON DELETE CASCADE ON UPDATE CASCADE,
      group_id   TEXT NOT NULL
    );
    CREATE INDEX product_twins_by_group ON product_twins(group_id);
  `,
  `
    ALTER TABLE orders ADD COLUMN request_id TEXT;
    CREATE UNIQUE INDEX orders_by_request ON orders(request_id);
  `,
  estimateCountryDelivery,
  `
    ALTER TABLE service_requests ADD COLUMN crm_pending INTEGER NOT NULL DEFAULT 0;
    ALTER TABLE service_requests ADD COLUMN crm_error TEXT;
  `,
];

const FRAME_TYPE = /^\d[0-9A-Z]{0,9}$/;
const FRAME_NUMBER = /^[0-9A-ZА-ЯЁ]+$/;

function storageSkuPart(storageCode) {
  return String(storageCode ?? "")
    .trim()
    .replace(/\s+/g, "-")
    .replace(/-{2,}/g, "-")
    .replace(/^-|-$/g, "");
}

function frameNumber(sku) {
  const value = sku.toUpperCase();
  const parts = value.split("-").filter(Boolean);
  return parts.length > 1 && FRAME_TYPE.test(parts[parts.length - 1]) ? parts[0] : value;
}

function composedSku(sku, storage, frameType) {
  if (frameType) {
    const number = frameNumber(sku);
    return FRAME_NUMBER.test(number) ? [number, storage, frameType].filter(Boolean).join("-") : sku;
  }
  return storage && !sku.endsWith(`-${storage}`) ? `${sku}-${storage}` : sku;
}

function frameImagesToFiles(db) {
  db.exec("ALTER TABLE frame_types ADD COLUMN frame_image_file TEXT");
  const dir = path.join(path.dirname(db.name), "frame-images");
  const rows = db
    .prepare("SELECT category_id, type, frame_image FROM frame_types WHERE frame_image IS NOT NULL")
    .all();
  if (rows.length) fs.mkdirSync(dir, { recursive: true });
  const update = db.prepare(
    "UPDATE frame_types SET frame_image_file = ?, frame_image = NULL WHERE category_id = ? AND type = ?",
  );
  for (const row of rows) {
    const name = `${crypto.createHash("sha256").update(row.frame_image).digest("hex")}.img`;
    const file = path.join(dir, name);
    if (!fs.existsSync(file)) fs.writeFileSync(file, row.frame_image);
    update.run(name, row.category_id, row.type);
  }
}

function specWeightKg(value) {
  const match = String(value).replace(",", ".").match(/(\d+(?:\.\d+)?)\s*(кг|kg|г|гр|g)?/i);
  if (!match) return null;
  const amount = Number(match[1]);
  if (!Number.isFinite(amount) || amount <= 0) return null;
  const unit = (match[2] ?? "кг").toLowerCase();
  return unit.startsWith("г") || unit === "g" ? amount / 1000 : amount;
}

function weightFromSpecs(db) {
  const rows = db.prepare("SELECT id, data FROM products").all();
  const write = db.prepare("UPDATE products SET data = ? WHERE id = ?");
  for (const row of rows) {
    const product = JSON.parse(row.data);
    if (product.weight || product.optionGroups?.length) continue;
    const spec = (product.specs ?? []).find((entry) => /^вес/i.test(String(entry.name).trim()));
    const weight = spec ? specWeightKg(spec.value) : null;
    if (!weight) continue;
    product.weight = Math.round(weight * 1000) / 1000;
    write.run(JSON.stringify(product), row.id);
  }
}

function composeStorageSkus(db) {
  const frameTypes = new Map(
    db
      .prepare("SELECT product_id AS productId, category_id AS categoryId, type FROM frame_type_products")
      .all()
      .map((row) => [row.productId, row]),
  );
  const rows = db.prepare("SELECT id, category_id AS categoryId, data FROM products").all();
  const taken = new Set(rows.map((row) => JSON.parse(row.data).sku).filter(Boolean));
  const remember = db.prepare("INSERT OR IGNORE INTO vdf_articles (product_id, article) VALUES (?, ?)");
  const write = db.prepare("UPDATE products SET data = ?, updated_at = ? WHERE id = ?");

  for (const row of rows) {
    const product = JSON.parse(row.data);
    const sku = String(product.sku ?? "").trim();
    if (!sku) continue;
    const member = frameTypes.get(row.id);
    const frameType = member && member.categoryId === row.categoryId ? member.type : "";
    const next = composedSku(sku, storageSkuPart(product.storageCode), frameType);
    if (next === sku || taken.has(next)) continue;
    taken.add(next);
    remember.run(row.id, sku);
    product.sku = next;
    write.run(JSON.stringify(product), Date.now(), row.id);
  }
}

function sideKind(value) {
  const label = String(value.label ?? "");
  if (value.id === "para" || /пара|комплект/i.test(label)) return "pair";
  if (/прав/i.test(label)) return "right";
  if (/лев/i.test(label)) return "left";
  return null;
}

function derivePairStock(db) {
  const rows = db.prepare("SELECT id, data FROM products").all();
  const write = db.prepare("UPDATE products SET in_stock = ?, data = ? WHERE id = ?");

  for (const row of rows) {
    const product = JSON.parse(row.data);
    const group = (product.optionGroups ?? []).find((entry) =>
      entry.values.some((value) => value.stockQty !== undefined),
    );
    if (!group || !(group.id === "storona" || /^сторона$/i.test(String(group.name).trim()))) continue;
    const find = (kind) => group.values.find((value) => sideKind(value) === kind);
    const right = find("right");
    const left = find("left");
    const pair = find("pair");
    if (!right || !left || !pair) continue;

    pair.stockQty = Math.min(right.stockQty ?? 0, left.stockQty ?? 0);
    delete pair.inStock;
    if (pair.stockQty <= 0) pair.inStock = false;
    product.stockQty = group.values.reduce(
      (sum, value) => (value === pair ? sum : sum + (value.stockQty ?? 0)),
      0,
    );
    product.inStock = product.stockQty > 0;
    const data = JSON.stringify(product);
    if (data !== row.data) write.run(product.inStock ? 1 : 0, data, row.id);
  }
}

function deriveSideWeights(db) {
  const rows = db.prepare("SELECT id, data FROM products").all();
  const write = db.prepare("UPDATE products SET data = ? WHERE id = ?");
  const round = (value) => Math.round(value * 100) / 100;

  for (const row of rows) {
    const product = JSON.parse(row.data);
    for (const group of product.optionGroups ?? []) {
      if (!(group.id === "storona" || /^сторона$/i.test(String(group.name).trim()))) continue;
      const find = (kind) => group.values.find((value) => sideKind(value) === kind);
      const right = find("right");
      const left = find("left");
      const pair = find("pair");
      if (!right || !left || !pair) continue;

      const unit = right.weight ?? left.weight;
      if (unit) {
        right.weight = round(unit);
        left.weight = round(unit);
      }
      const pairUnit = unit ?? product.weight;
      if (pairUnit) pair.weight = round(pairUnit * 2);
    }
    const data = JSON.stringify(product);
    if (data !== row.data) write.run(data, row.id);
  }
}

const NOW_MS = "CAST((julianday('now') - 2440587.5) * 86400000 AS INTEGER)";

function trackOutOfStockSince(db) {
  db.exec(`
    ALTER TABLE products ADD COLUMN out_of_stock_since INTEGER;

    CREATE TRIGGER products_stock_out AFTER UPDATE OF in_stock ON products
      WHEN NEW.in_stock = 0 AND OLD.in_stock != 0
    BEGIN
      UPDATE products SET out_of_stock_since = ${NOW_MS} WHERE rowid = NEW.rowid;
    END;

    CREATE TRIGGER products_stock_back AFTER UPDATE OF in_stock ON products
      WHEN NEW.in_stock != 0 AND NEW.out_of_stock_since IS NOT NULL
    BEGIN
      UPDATE products SET out_of_stock_since = NULL WHERE rowid = NEW.rowid;
    END;

    CREATE TRIGGER products_stock_out_on_insert AFTER INSERT ON products
      WHEN NEW.in_stock = 0 AND NEW.out_of_stock_since IS NULL
    BEGIN
      UPDATE products SET out_of_stock_since = ${NOW_MS} WHERE rowid = NEW.rowid;
    END;
  `);

  const lastSale = new Map();
  const orders = db.prepare("SELECT created_at, items FROM orders WHERE status != 'cancelled'").all();
  for (const order of orders) {
    let items;
    try {
      items = JSON.parse(order.items);
    } catch {
      continue;
    }
    if (!Array.isArray(items)) continue;
    for (const item of items) {
      const productId = String(item?.key ?? "").split("|")[0];
      if (productId && (lastSale.get(productId) ?? 0) < order.created_at) lastSale.set(productId, order.created_at);
    }
  }

  const write = db.prepare("UPDATE products SET out_of_stock_since = ? WHERE id = ?");
  for (const product of db.prepare("SELECT id, updated_at FROM products WHERE in_stock = 0").all()) {
    write.run(lastSale.get(product.id) ?? product.updated_at, product.id);
  }
}

function addOrderNumbers(db) {
  db.exec("ALTER TABLE orders ADD COLUMN number TEXT");
  const write = db.prepare("UPDATE orders SET number = ? WHERE id = ?");
  for (const order of db.prepare("SELECT id FROM orders ORDER BY id").all()) {
    write.run(uniqueOrderNumber(db), order.id);
  }
  db.exec("CREATE UNIQUE INDEX orders_by_number ON orders(number)");
}

function estimateCountryDelivery(db) {
  const row = db.prepare("SELECT value FROM settings WHERE key = 'site'").get();
  if (!row) return;
  const site = JSON.parse(row.value);
  for (const method of site.delivery?.methods ?? []) {
    if (method.requiresAddress && method.priceOnRequest) method.priceEstimate ??= 25;
  }
  db.prepare("UPDATE settings SET value = ? WHERE key = 'site'").run(JSON.stringify(site));
}

/**
 * Догоняет базу до последней версии. Каждый шаг в своей транзакции: если
 * миграция упадёт на середине, база останется на предыдущей версии целиком,
 * а не в полусобранном состоянии.
 */
export function migrate(db) {
  const current = db.pragma("user_version", { simple: true });

  for (let version = current; version < MIGRATIONS.length; version += 1) {
    db.exec("BEGIN");
    try {
      const step = MIGRATIONS[version];
      if (typeof step === "function") step(db);
      else db.exec(step);
      db.pragma(`user_version = ${version + 1}`);
      db.exec("COMMIT");
    } catch (error) {
      db.exec("ROLLBACK");
      throw new Error(
        `Миграция базы №${version + 1} не применилась: ${error.message}`,
      );
    }
  }

  return current;
}

/**
 * Открывает базу с теми же настройками, что и приложение.
 * Используется консольными скриптами; в приложении это делает src/lib/db.ts.
 */
export function openDatabase(Database, file) {
  const db = new Database(file);
  db.pragma("journal_mode = WAL");
  db.pragma("foreign_keys = ON");
  db.pragma("busy_timeout = 5000");
  db.pragma("synchronous = NORMAL");
  migrate(db);
  return db;
}
