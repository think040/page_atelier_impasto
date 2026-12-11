-- 자동 생성 파일: scripts/make-seed-sql.mjs (직접 고치지 말 것)

begin;

insert into public.courses (id, slug, type, title, subtitle, summary, price, thumbnail, detail_images, level, capacity, place, access_days, published, sort_order, created_at) values
  ('c-oneday', 'first-impasto', 'offline', '나의 첫 임파스토', '원데이 클래스 · 나이프 하나로 시작하기', '퇴근길에 들러 두 시간 반. 나이프 쥐는 법부터 차근차근 따라 하면 30×30cm 캔버스 한 점을 완성해 가져갑니다. 앞치마 · 토시와 모든 재료가 준비되어 있어 출근 복장 그대로 오셔도 돼요.', 68000, '/art/courses/matcha-oneday.webp', array['/samples/matcha-oneday-1.webp', '/samples/matcha-oneday-2.webp', '/samples/matcha-common-place.webp']::text[], '입문', 6, '로그아웃 아틀리에 2층 화실', null, true, 0, '2026-10-01'),
  ('c-regular', 'texture-of-feelings', 'offline', '감정의 결을 그리다', '정규 클래스 · 4주 과정 · 주 1회', '매주 목요일 저녁, 야근 없는 하루를 정해 두는 4주. 밑칠부터 두꺼운 마무리 층까지 ''fat over lean'' 순서로 나만의 작품 한 점을 천천히 완성합니다. 작품은 화실에서 말려 두니 빈손으로 오세요.', 240000, '/art/courses/matcha-regular.webp', array['/samples/matcha-regular-1.webp', '/samples/matcha-regular-2.webp', '/samples/matcha-common-place.webp']::text[], '초급', 5, '로그아웃 아틀리에 2층 화실', null, true, 1, '2026-10-05'),
  ('c-online-basic', 'knife-at-home', 'online', '집에서 시작하는 나이프 페인팅', '온라인 VOD · DIY 키트와 함께', '저녁을 먹고 치운 식탁 위에서. DIY 키트 하나와 영상 8편이면 충분합니다. 한 편 5~18분이라 하루 한두 편씩, 나이프 각도와 힘 조절을 클로즈업 영상으로 보여 드려요.', 49000, '/art/courses/matcha-online-basic.webp', array['/samples/matcha-online-1.webp', '/samples/matcha-online-2.webp']::text[], '입문', null, null, 365, true, 2, '2026-10-10'),
  ('c-online-color', 'color-of-today', 'online', '오늘의 색 — 감정 팔레트 만들기', '온라인 VOD · 짧은 영상 5편', '오늘 하루의 기분을 세 가지 색으로 골라 섞는 연습. 영상 5편, 한 편 15분 안쪽이라 퇴근 후 잠깐이면 충분해요. 정답 없는 색 조합을 편하게 시도해 봅니다.', 29000, '/art/courses/matcha-online-color.webp', array['/samples/matcha-online-2.webp']::text[], '입문', null, null, 365, true, 3, '2026-10-18')
on conflict (id) do update set slug = excluded.slug, type = excluded.type, title = excluded.title,
  subtitle = excluded.subtitle, summary = excluded.summary, price = excluded.price, thumbnail = excluded.thumbnail,
  detail_images = excluded.detail_images, level = excluded.level, capacity = excluded.capacity,
  place = excluded.place, access_days = excluded.access_days, published = excluded.published, sort_order = excluded.sort_order;

insert into public.sections (id, course_id, title, sort_order) values
  ('s-oneday', 'c-oneday', '12월 회차', 0),
  ('s-reg-1', 'c-regular', '1–2주차 · 바탕 만들기', 0),
  ('s-reg-2', 'c-regular', '3–4주차 · 두께 올리기', 1),
  ('s-on-1', 'c-online-basic', '준비', 0),
  ('s-on-2', 'c-online-basic', '그리기', 1),
  ('s-on-3', 'c-online-basic', '마무리', 2),
  ('s-co-1', 'c-online-color', '색 고르기', 0)
on conflict (id) do update set course_id = excluded.course_id, title = excluded.title, sort_order = excluded.sort_order;

insert into public.lessons (id, section_id, course_id, title, duration_min, preview, mux_playback_id, schedule_date, start_time, end_time, place, note, sort_order) values
  ('l-od-1', 's-oneday', 'c-oneday', '토요일 오후반', 150, false, null, '2026-12-05'::date, '14:00'::time, '16:30'::time, '로그아웃 아틀리에 2층 화실', null, 0),
  ('l-od-2', 's-oneday', 'c-oneday', '수요일 저녁반', 150, false, null, '2026-12-09'::date, '19:30'::time, '22:00'::time, '로그아웃 아틀리에 2층 화실', null, 1),
  ('l-od-3', 's-oneday', 'c-oneday', '토요일 오후반', 150, false, null, '2026-12-12'::date, '14:00'::time, '16:30'::time, '로그아웃 아틀리에 2층 화실', null, 2),
  ('l-od-4', 's-oneday', 'c-oneday', '일요일 오전반', 150, false, null, '2026-12-20'::date, '10:30'::time, '13:00'::time, '로그아웃 아틀리에 2층 화실', null, 3),
  ('l-rg-1', 's-reg-1', 'c-regular', '색을 고르는 시간 — 오늘의 감정 팔레트', 150, false, null, '2027-01-07'::date, '19:30'::time, '22:00'::time, '로그아웃 아틀리에 2층 화실', null, 0),
  ('l-rg-2', 's-reg-1', 'c-regular', '얇은 밑칠 · 구도 잡기', 150, false, null, '2027-01-14'::date, '19:30'::time, '22:00'::time, '로그아웃 아틀리에 2층 화실', null, 1),
  ('l-rg-3', 's-reg-2', 'c-regular', '나이프로 쌓기 — 누르고, 밀고, 멈추기', 150, false, null, '2027-01-21'::date, '19:30'::time, '22:00'::time, '로그아웃 아틀리에 2층 화실', null, 0),
  ('l-rg-4', 's-reg-2', 'c-regular', '마무리 층과 빛 확인 · 작품 사진 촬영', 150, false, null, '2027-01-28'::date, '19:30'::time, '22:00'::time, '로그아웃 아틀리에 2층 화실', null, 1),
  ('l-on-1', 's-on-1', 'c-online-basic', '키트 열어 보기 · 작업 자리 만들기', 6, true, null, null, null, null, null, null, 0),
  ('l-on-2', 's-on-1', 'c-online-basic', '나이프 쥐는 법과 세 가지 기본 동작', 11, true, null, null, null, null, null, null, 1),
  ('l-on-3', 's-on-2', 'c-online-basic', '배경 — 얇게, 넓게', 14, false, null, null, null, null, null, null, 0),
  ('l-on-4', 's-on-2', 'c-online-basic', '꽃잎 하나 — 떠서 누르고 들어 올리기', 18, false, null, null, null, null, null, null, 1),
  ('l-on-5', 's-on-2', 'c-online-basic', '줄기와 결 — 긁어내기', 12, false, null, null, null, null, null, null, 2),
  ('l-on-6', 's-on-2', 'c-online-basic', '두께 올리기 — 가장 밝은 곳부터', 16, false, null, null, null, null, null, null, 3),
  ('l-on-7', 's-on-3', 'c-online-basic', '말리기와 보관 — 몇 주를 기다리는 이유', 7, false, null, null, null, null, null, null, 0),
  ('l-on-8', 's-on-3', 'c-online-basic', '창가에 걸어 보기 · 빛에 따라 달라지는 그림', 5, false, null, null, null, null, null, null, 1),
  ('l-co-1', 's-co-1', 'c-online-color', '세 가지 색만 고르기', 8, true, null, null, null, null, null, null, 0),
  ('l-co-2', 's-co-1', 'c-online-color', '따뜻한 색 · 차가운 색 섞기', 12, false, null, null, null, null, null, null, 1),
  ('l-co-3', 's-co-1', 'c-online-color', '흰색으로 밝히기, 회색으로 가라앉히기', 10, false, null, null, null, null, null, null, 2),
  ('l-co-4', 's-co-1', 'c-online-color', '작은 캔버스 세 장 연습', 15, false, null, null, null, null, null, null, 3),
  ('l-co-5', 's-co-1', 'c-online-color', '오늘의 색 기록하기', 6, false, null, null, null, null, null, null, 4)
on conflict (id) do update set section_id = excluded.section_id, title = excluded.title,
  duration_min = excluded.duration_min, preview = excluded.preview, schedule_date = excluded.schedule_date,
  start_time = excluded.start_time, end_time = excluded.end_time, place = excluded.place, note = excluded.note,
  sort_order = excluded.sort_order;

insert into public.kits (id, slug, name, price, stock, thumbnail, detail_images, description, contents, published, sort_order) values
  ('k-starter', 'starter-kit', '나이프 페인팅 스타터 키트', 39000, 24, '/art/kits/matcha-starter.webp', array['/samples/matcha-kit-1.webp']::text[], '온라인 클래스 「집에서 시작하는 나이프 페인팅」 순서대로 담은 기본 키트입니다. 퇴근길 택배함에서 꺼내 그날 저녁 바로 시작할 수 있어요.', array['팔레트 나이프 2종', '유화 물감 6색 (40ml)', '30×30cm 캔버스 1개', '종이 팔레트', '앞치마', '린시드 오일 · 붓 세척액']::text[], true, 0),
  ('k-color', 'color-kit', '감정 팔레트 컬러 키트', 26000, 18, '/art/kits/matcha-color.webp', array['/samples/matcha-kit-1.webp']::text[], '15×15cm 작은 캔버스 세 장과 혼색 연습용 물감 9색. 하루에 한 장, 그날의 색을 기록해 보세요.', array['유화 물감 9색 (20ml)', '15×15cm 캔버스 3개', '팔레트 나이프 1개', '색 기록 카드 10장']::text[], true, 1),
  ('k-refill', 'refill-kit', '두께용 리필 세트', 18000, 40, '/art/kits/matcha-refill.webp', '{}'::text[], '임파스토에 많이 쓰는 흰색과 미디엄을 넉넉하게. 주말 한 점, 평일 저녁 몇 점을 더 그릴 만큼 담았어요.', array['티타늄 화이트 200ml', '임파스토 미디엄 100ml', '캔버스 30×30cm 1개']::text[], true, 2)
on conflict (id) do update set slug = excluded.slug, name = excluded.name, price = excluded.price,
  stock = excluded.stock, thumbnail = excluded.thumbnail, detail_images = excluded.detail_images,
  description = excluded.description, contents = excluded.contents, published = excluded.published,
  sort_order = excluded.sort_order;

insert into public.course_kits (course_id, kit_id, sort_order) values
  ('c-online-basic', 'k-starter', 0),
  ('c-online-color', 'k-color', 0)
on conflict (course_id, kit_id) do update set sort_order = excluded.sort_order;

insert into public.student_works (id, image, title, student_name, course_title, caption, published, created_at) values
  ('sw1', '/art/students/matcha-01.webp', '수요일의 연두', '김*연', '감정의 결을 그리다', '회의가 길었던 날. 연두색을 세 번 덮었다.', true, '2026-11-02'),
  ('sw2', '/art/students/matcha-02.webp', '초록 숨', '이*호', '나의 첫 임파스토', '처음 잡아 본 나이프. 생각보다 무거웠다.', true, '2026-11-05'),
  ('sw3', '/art/students/matcha-03.webp', '새벽 세 시', '정*아', '집에서 시작하는 나이프 페인팅', '잠이 안 와서 식탁에서. 다음 날 아침 빛에서 다시 보니 다른 그림 같았다.', true, '2026-11-08'),
  ('sw4', '/art/students/matcha-04.webp', '연둣빛 퇴근', '최*민', '감정의 결을 그리다', '', true, '2026-11-10'),
  ('sw5', '/art/students/matcha-05.webp', '바다 생각', '한*솔', '나의 첫 임파스토', '가고 싶었던 바다를 대신 그렸다.', true, '2026-11-12'),
  ('sw6', '/art/students/matcha-06.webp', '말 대신', '윤*서', '감정의 결을 그리다', '하고 싶은 말이 많았던 한 주.', true, '2026-11-15'),
  ('sw7', '/art/students/matcha-07.webp', '오후 네 시', '오*린', '오늘의 색 — 감정 팔레트 만들기', '', true, '2026-11-18'),
  ('sw8', '/art/students/matcha-08.webp', '녹차색 연습', '강*우', '오늘의 색 — 감정 팔레트 만들기', '세 장 중 제일 마음에 드는 것.', true, '2026-11-19'),
  ('sw9', '/art/students/matcha-09.webp', '밤의 결', '임*경', '나의 첫 임파스토', '선생님이 이 결은 그대로 두자고 하셨다.', true, '2026-11-21'),
  ('sw10', '/art/works/work-04.webp', '(검토 중)', '서*현', '감정의 결을 그리다', '', false, '2026-11-24')
on conflict (id) do update set image = excluded.image, title = excluded.title, student_name = excluded.student_name,
  course_title = excluded.course_title, caption = excluded.caption, published = excluded.published;

insert into public.exhibition_artworks (id, position, title, year, medium, width_cm, height_cm, image, note) values
  ('w01', 1, '퇴근길의 붉은 결', 2024, 'Oil, palette knife on linen', 90, 60, '/art/exhibition/gallery-01.webp', '하루치 말을 삼킨 저녁. 붉은 물감을 나이프 끝으로 밀어 올린 자리마다 빛이 걸린다.'),
  ('w02', 2, '모니터가 꺼진 뒤', 2024, 'Oil on canvas', 90, 45, '/art/exhibition/gallery-02.webp', '푸른 화면의 잔상을 두껍게 덮었다. 덮을수록 표면은 오히려 밝아졌다.'),
  ('w03', 3, '창가, 오후 네 시', 2023, 'Oil, impasto', 80, 80, '/art/exhibition/gallery-03.webp', '같은 그림도 해가 기울면 다른 그림이 된다. 오후 네 시의 각도를 기록해 둔 작품.'),
  ('w04', 4, '겹', 2023, 'Oil, cold wax', 90, 50.6, '/art/exhibition/gallery-04.webp', 'fat over lean. 얇은 층 위에 두꺼운 층. 서두르지 않고 마르기를 기다린 시간.'),
  ('w05', 5, '삼킨 말들', 2025, 'Oil, palette knife', 90, 45, '/art/exhibition/gallery-05.webp', '''네, 알겠습니다''를 백 번쯤 하고 난 날의 색.'),
  ('w06', 6, '알림 없음', 2025, 'Oil on linen', 90, 69.5, '/art/exhibition/gallery-06.webp', '휴대폰을 가방에 넣어 두고 두 시간. 나이프가 캔버스를 스치는 소리만 남았다.

원작: 빈센트 반 고흐, 「붓꽃」(Irises), 1889 · 퍼블릭 도메인'),
  ('w07', 7, '새벽의 두께', 2024, 'Oil, impasto', 87, 90, '/art/exhibition/gallery-07.webp', '밤새 꺼지지 않던 생각을 한 겹씩 쌓아 두었다. 아침 빛이 그 결을 따라 흐른다.'),
  ('w08', 8, '손끝의 온도', 2025, 'Oil, palette knife on linen', 80, 77, '/art/exhibition/gallery-08.webp', '누르는 힘, 미는 방향, 멈춘 자리. 캔버스는 손의 움직임을 그대로 기억한다.

원작: 클로드 모네, 「수련」(Water Lilies), 1906 · 퍼블릭 도메인'),
  ('w09', 9, '다시, 빛', 2025, 'Oil, impasto', 90, 71.3, '/art/exhibition/gallery-09.webp', '풀어 놓은 감정이 마르고 나면, 그 위에 내려앉는 빛은 새로운 기억이 된다.

원작: 빈센트 반 고흐, 「별이 빛나는 밤」(The Starry Night), 1889 · 퍼블릭 도메인')
on conflict (id) do update set position = excluded.position, title = excluded.title, year = excluded.year,
  medium = excluded.medium, width_cm = excluded.width_cm, height_cm = excluded.height_cm,
  image = excluded.image, note = excluded.note;

commit;
