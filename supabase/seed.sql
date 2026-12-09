-- 자동 생성 파일: scripts/make-seed-sql.mjs (직접 고치지 말 것)

begin;

insert into public.courses (id, slug, type, title, subtitle, summary, price, thumbnail, detail_images, level, capacity, place, published, sort_order, created_at) values
  ('c-oneday', 'first-impasto', 'offline', '나의 첫 임파스토', '원데이 클래스 · 나이프 하나로 시작하기', '처음 오신 분도 나이프 쥐는 법부터 차근차근. 30×30cm 캔버스 한 점을 완성해 가져갑니다. 앞치마와 모든 재료가 준비되어 있어요.', 68000, '/art/courses/course-oneday.webp', array['/samples/detail-oneday-1.webp', '/samples/detail-oneday-2.webp', '/samples/detail-common-place.webp']::text[], '입문', 6, '로그아웃 아틀리에 2층 화실', true, 0, '2026-10-01'),
  ('c-regular', 'texture-of-feelings', 'offline', '감정의 결을 그리다', '정규 클래스 · 4주 과정 · 주 1회', '매주 한 번, 두 시간 반. 밑칠부터 두꺼운 마무리 층까지 ''fat over lean'' 순서로 나만의 작품 한 점을 천천히 완성합니다.', 240000, '/art/courses/course-regular.webp', array['/samples/detail-regular-1.webp', '/samples/detail-regular-2.webp', '/samples/detail-common-place.webp']::text[], '초급', 5, '로그아웃 아틀리에 2층 화실', true, 1, '2026-10-05'),
  ('c-online-basic', 'knife-at-home', 'online', '집에서 시작하는 나이프 페인팅', '온라인 VOD · DIY 키트와 함께', '퇴근 후 식탁 위에서. DIY 키트 하나와 영상 8편이면 충분합니다. 나이프 각도와 힘 조절을 클로즈업 영상으로 보여 드려요.', 49000, '/art/courses/course-online-basic.webp', array['/samples/detail-online-1.webp', '/samples/detail-online-2.webp']::text[], '입문', null, null, true, 2, '2026-10-10'),
  ('c-online-color', 'color-of-today', 'online', '오늘의 색 — 감정 팔레트 만들기', '온라인 VOD · 짧은 영상 5편', '그날의 기분을 세 가지 색으로 골라 섞는 연습. 정답 없는 색 조합을 편하게 시도해 봅니다.', 29000, '/art/courses/course-online-color.webp', array['/samples/detail-online-2.webp']::text[], '입문', null, null, true, 3, '2026-10-18')
on conflict (id) do update set slug = excluded.slug, type = excluded.type, title = excluded.title,
  subtitle = excluded.subtitle, summary = excluded.summary, price = excluded.price, thumbnail = excluded.thumbnail,
  detail_images = excluded.detail_images, level = excluded.level, capacity = excluded.capacity,
  place = excluded.place, published = excluded.published, sort_order = excluded.sort_order;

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
  ('k-starter', 'starter-kit', '나이프 페인팅 스타터 키트', 39000, 24, '/art/kits/kit-starter.webp', array['/samples/detail-kit-1.webp']::text[], '온라인 클래스 「집에서 시작하는 나이프 페인팅」에 맞춰 구성한 기본 키트입니다.', array['팔레트 나이프 2종', '유화 물감 6색 (40ml)', '30×30cm 캔버스 1개', '종이 팔레트', '앞치마', '린시드 오일 · 붓 세척액']::text[], true, 0),
  ('k-color', 'color-kit', '감정 팔레트 컬러 키트', 26000, 18, '/art/kits/kit-color.webp', array['/samples/detail-kit-1.webp']::text[], '작은 캔버스 세 장과 혼색 연습용 물감 세트.', array['유화 물감 9색 (20ml)', '15×15cm 캔버스 3개', '팔레트 나이프 1개', '색 기록 카드 10장']::text[], true, 1),
  ('k-refill', 'refill-kit', '두께용 리필 세트', 18000, 40, '/art/kits/kit-refill.webp', '{}'::text[], '임파스토에 많이 쓰는 흰색과 미디엄을 넉넉하게.', array['티타늄 화이트 200ml', '임파스토 미디엄 100ml', '캔버스 30×30cm 1개']::text[], true, 2)
on conflict (id) do update set slug = excluded.slug, name = excluded.name, price = excluded.price,
  stock = excluded.stock, thumbnail = excluded.thumbnail, detail_images = excluded.detail_images,
  description = excluded.description, contents = excluded.contents, published = excluded.published,
  sort_order = excluded.sort_order;

insert into public.course_kits (course_id, kit_id, sort_order) values
  ('c-online-basic', 'k-starter', 0),
  ('c-online-color', 'k-color', 0)
on conflict (course_id, kit_id) do update set sort_order = excluded.sort_order;

insert into public.student_works (id, image, title, student_name, course_title, caption, published, created_at) values
  ('sw1', '/art/students/st-01.webp', '수요일의 보라', '김*연', '감정의 결을 그리다', '회의가 길었던 날. 보라색을 세 번 덮었다.', true, '2026-11-02'),
  ('sw2', '/art/students/st-02.webp', '초록 숨', '이*호', '나의 첫 임파스토', '처음 잡아 본 나이프. 생각보다 무거웠다.', true, '2026-11-05'),
  ('sw3', '/art/students/st-03.webp', '새벽 세 시', '정*아', '집에서 시작하는 나이프 페인팅', '잠이 안 와서 식탁에서. 다음 날 아침 빛에서 다시 보니 다른 그림 같았다.', true, '2026-11-08'),
  ('sw4', '/art/students/st-04.webp', '노란 퇴근', '최*민', '감정의 결을 그리다', '', true, '2026-11-10'),
  ('sw5', '/art/students/st-05.webp', '바다 생각', '한*솔', '나의 첫 임파스토', '가고 싶었던 바다를 대신 그렸다.', true, '2026-11-12'),
  ('sw6', '/art/students/st-06.webp', '말 대신', '윤*서', '감정의 결을 그리다', '하고 싶은 말이 많았던 한 주.', true, '2026-11-15'),
  ('sw7', '/art/students/st-07.webp', '오후 네 시', '오*린', '오늘의 색 — 감정 팔레트 만들기', '', true, '2026-11-18'),
  ('sw8', '/art/students/st-08.webp', '주황 연습', '강*우', '오늘의 색 — 감정 팔레트 만들기', '세 장 중 제일 마음에 드는 것.', true, '2026-11-19'),
  ('sw9', '/art/students/st-09.webp', '붉은 결', '임*경', '나의 첫 임파스토', '선생님이 이 결은 그대로 두자고 하셨다.', true, '2026-11-21'),
  ('sw10', '/art/works/work-04.webp', '(검토 중)', '서*현', '감정의 결을 그리다', '', false, '2026-11-24')
on conflict (id) do update set image = excluded.image, title = excluded.title, student_name = excluded.student_name,
  course_title = excluded.course_title, caption = excluded.caption, published = excluded.published;

insert into public.exhibition_artworks (id, position, title, year, medium, width_cm, height_cm, image, note) values
  ('w01', 1, '분홍 소음', 2025, 'Oil, palette knife on linen', 60, 80, '/art/exhibition/ex-01.webp', '사무실의 웅성거림을 분홍으로 바꿔 칠했다. 소리가 많던 날일수록 결이 길어진다.'),
  ('w02', 2, '호박색 소용돌이', 2024, 'Oil, impasto on canvas', 90, 60, '/art/exhibition/ex-02.webp', '퇴근 버스 창에 번지던 가로등 빛. 맴돌던 생각이 한 자리로 모여드는 모양을 그렸다.'),
  ('w03', 3, '보랏빛 수면', 2025, 'Oil on canvas', 80, 80, '/art/exhibition/ex-03.webp', '가라앉히려 할수록 떠오르는 것들이 있다. 해가 진 연못의 색으로 그 마음을 덮었다.'),
  ('w04', 4, '녹슨 서랍', 2023, 'Oil, cold wax on panel', 72, 90, '/art/exhibition/ex-04.webp', '오래 열지 않은 서랍 속의 마음. 쌓아 올린 붓 자국마다 지난 계절이 묻어 있다.'),
  ('w05', 5, '겨울 파도', 2024, 'Oil, palette knife on linen', 96, 60, '/art/exhibition/ex-05.webp', '소리를 지운 바다. 하얗게 부서지는 물마루만 남겨 두었다.'),
  ('w06', 6, '서리 잎', 2025, 'Oil, impasto on canvas', 60, 90, '/art/exhibition/ex-06.webp', '색을 모두 걷어 내니 잎의 두께만 남았다. 빛이 비스듬히 들 때 가장 잘 보이는 그림.'),
  ('w07', 7, '야근의 정원', 2024, 'Oil, palette knife on canvas', 90, 72, '/art/exhibition/ex-07.webp', '불 꺼진 사무실 창밖에 피어 있던 꽃. 어둠 속이라 주황이 더 선명했다.'),
  ('w08', 8, '경계', 2023, 'Oil, mixed media on linen', 80, 80, '/art/exhibition/ex-08.webp', '해야 하는 일과 하고 싶은 일 사이. 찢긴 선 하나로 두 땅을 나눴다.'),
  ('w09', 9, '라벤더 오후', 2025, 'Oil, palette knife on linen', 72, 90, '/art/exhibition/ex-09.webp', '아무 약속 없는 오후의 빛. 흩어진 꽃잎을 굳이 정리하지 않았다.')
on conflict (id) do update set position = excluded.position, title = excluded.title, year = excluded.year,
  medium = excluded.medium, width_cm = excluded.width_cm, height_cm = excluded.height_cm,
  image = excluded.image, note = excluded.note;

commit;
