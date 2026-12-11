import Link from "next/link";
import HeroView from "@/components/three/HeroView";
import ClassPreview from "@/components/home/ClassPreview";
import LightShift from "@/components/home/LightShift";
import VisitMap from "@/components/home/VisitMap";
import { ScrollHint, ScrollProgress } from "@/components/home/ScrollCues";
import Reveal from "@/components/site/Reveal";
import RevealTitle from "@/components/site/RevealTitle";
import SiteData from "@/components/site/SiteData";
import InfoText from "@/components/site/InfoText";
import { getSiteInfo, getSiteSettings } from "@/lib/queries/public";
import styles from "./home.module.css";

const step = (i: number) => ({ "--i": i }) as React.CSSProperties;

// 카피 근거: docs/04-copy-empathy.md → docs/05-atelier-renewal.md (빛 공해 → 촉각 정화 → 새로운 시각·기억)
export default async function Home() {
  // 관리자가 저장한 렌더링 설정 (캐시 · 저장하면 갱신)
  const [settings, info] = await Promise.all([getSiteSettings(), getSiteInfo()]);
  return (
    <>
      {/* ── 히어로: 3D 작품 감상실 위에 소개글 ── */}
      <section id="hero" className={styles.hero}>
        <SiteData value={{ settings }}>
          <HeroView info={info}>
            <div className={styles.heroText}>
              <p className={`${styles.heroKicker} ${styles.rise}`} style={step(0)}>
                <InfoText info={info} field="heroKicker" />
              </p>
              <RevealTitle as="h1" eager lines={["화면의 빛에서,", "잠시 로그아웃."]} />
              <p className={`${styles.heroLead} ${styles.rise}`} style={step(4)}>
                <span className={styles.leadLong}>
                  하루 종일 스스로 빛나는 화면을 보셨다면,
                  <br />
                  오늘은 빛을 받아야 보이는 그림을 만들어 보세요.
                  <br />
                  나이프로 물감을 두껍게 쌓는 임파스토 화실입니다.
                </span>
                <span className={styles.leadShort}>스스로 빛나는 화면 대신, 빛을 받아야 보이는 그림을 만듭니다.</span>
              </p>
              <div className={`${styles.heroCta} ${styles.rise}`} style={step(6)}>
                <Link href="/class" className="btn btn-key">
                  클래스 예약하기 <span className="btn-arrow">→</span>
                </Link>
                <Link href="/exhibition" className={`btn btn-ghost ${styles.ghostLight}`}>
                  전시실 둘러보기
                </Link>
              </div>
            </div>
          </HeroView>
        </SiteData>
        <ScrollHint />
      </section>
      <ScrollProgress startId="hero" />


      {/* ── 1. 공감 · 빛 공해 ── */}
      <section className={`container ${styles.sec}`}>
        <Reveal className={styles.mark}>
          <p className="eyebrow">하루의 빛</p>
        </Reveal>
        <RevealTitle className={styles.quote} lines={["“네, 알겠습니다.”", "“괜찮아요, 제가 할게요.”"]} />
        <Reveal className={styles.secBody} index={2}>
          <p>
            하루에도 몇 번씩 속마음과 조금 다른 말을 화면에 적어 보냅니다.
            <br />
            메시지에는 웃는 이모티콘을 붙이고, 회의실에서는 표정을 정리하고,
            <br />
            퇴근길 지하철에서는 아무 생각 없이 화면만 넘깁니다.
          </p>
          <p>아침엔 휴대폰, 낮엔 모니터, 밤엔 다시 휴대폰. 눈은 하루 내내 스스로 빛나는 납작한 화면을 봅니다.</p>
          <p className={styles.ask}>
            <span className={styles.askLine}>그렇게 하루가 끝나면, 삼킨 말들은 어디로 갈까요?</span>
          </p>
        </Reveal>
      </section>

      {/* ── 2. 손 · 촉각 정화 ── */}
      <section className={styles.handWrap}>
        <div className={`container ${styles.sec}`}>
          <Reveal className={styles.mark}>
            <p className="eyebrow">손</p>
          </Reveal>
          <RevealTitle className={styles.secTitle} lines={["밀면, 물감이 밀어냅니다."]} />
          <Reveal className={styles.secBody} index={1}>
            <p>
              나이프로 물감을 누르면 손바닥에 묵직한 저항이 돌아옵니다. 키보드처럼 가볍게 눌리지 않아요. 힘을 준 만큼 물감이
              밀리고, 밀린 만큼 결이 남습니다.
            </p>
            <p>
              화가 난 날은 세게 밀어내고, 마음이 무거운 날은 천천히 덮습니다. 말로 정리하기 어려운 것은 정리하지 않아도 됩니다.
              두 시간 동안 손이 할 일을 마치고 나면, 꾹 참았던 것이 조금은 손 밖으로 나와 있습니다.
            </p>
          </Reveal>
          <div className={styles.flow}>
            <Reveal as="article">
              <span className={styles.flowNo}>01</span>
              <h3>누르는 힘</h3>
              <p>손바닥에 돌아오는 무게. 그날 준 힘이 그대로 물감의 두께가 됩니다.</p>
            </Reveal>
            <Reveal as="article" index={1}>
              <span className={styles.flowNo}>02</span>
              <h3>미는 방향</h3>
              <p>거칠게 밀어낸 자리도, 천천히 덮은 자리도 고르게 다듬어지지 않은 채 결로 남습니다.</p>
            </Reveal>
            <Reveal as="article" index={2}>
              <span className={styles.flowNo}>03</span>
              <h3>멈춘 자리</h3>
              <p>나이프를 멈춘 곳에는 물감이 솟아 작은 언덕이 생깁니다. 망설인 순간도 흔적이 됩니다.</p>
            </Reveal>
          </div>
        </div>
      </section>

      {/* ── 3. 빛 · 새로운 시각과 기억 ── */}
      <section className={`container ${styles.sec}`}>
        <Reveal className={styles.mark}>
          <p className="eyebrow">빛</p>
        </Reveal>
        <RevealTitle className={styles.secTitle} lines={["같은 그림, 다른 오후."]} />
        <Reveal className={styles.secBody} index={1}>
          <p>
            마른 물감의 결은 빛을 받아야 보입니다. 오전 창가에서는 결마다 짧은 그림자가 서고, 저녁 조명 아래에서는 색이 깊게
            가라앉습니다.
          </p>
          <p>집에 걸어 둔 그림은 빛이 바뀔 때마다 조금씩 달라 보이고, 그날의 손놀림은 볼 때마다 새로운 모습으로 다시 기억됩니다.</p>
        </Reveal>
        <Reveal className={styles.lightFig} index={2}>
          <LightShift />
        </Reveal>
      </section>

      {/* ── 4. 임파스토 ── */}
      <section className={styles.handWrap}>
        <div className={`container ${styles.sec}`}>
          <Reveal className={styles.mark}>
            <p className="eyebrow">Impasto</p>
          </Reveal>
          <RevealTitle className={styles.secTitle} lines={["반죽처럼 두껍게"]} />
          <Reveal className={styles.secBody} index={1}>
            <p>
              임파스토(impasto)는 이탈리아어로 ‘반죽’입니다. 물감을 몇 밀리미터씩 두껍게 올려 붓과 나이프가 지나간 자리를 입체로
              남기는 유화 기법이에요. 렘브란트는 밝은 곳에만 물감을 두껍게 올려 빛을 강조했고, 반 고흐는 화면 전체의 붓 터치로
              움직임을 남겼습니다.
            </p>
            <p>
              두꺼운 물감은 겉이 먼저 마르고 속은 몇 주에 걸쳐 마릅니다. 그래서 아래층은 얇게, 위로 갈수록 두껍게 올리는
              ‘팻 오버 린(fat over lean)’ 순서를 지킵니다. 수업에서 차근차근 알려 드려요. 그래서 임파스토 그림은 스스로 빛나지
              않고, 빛을 받아 살아납니다.
            </p>
          </Reveal>
          <Reveal as="ul" className={styles.facts} index={2}>
            <li>
              <strong>입체감</strong>
              <span>손끝에 걸리는 물감의 두께</span>
            </li>
            <li>
              <strong>빛</strong>
              <span>스스로 빛나지 않고, 빛을 받아 살아나는 표면</span>
            </li>
            <li>
              <strong>흔적</strong>
              <span>힘과 방향이 그대로 남는 결</span>
            </li>
          </Reveal>
        </div>
      </section>

      {/* ── 5. 안심 ── */}
      <section className={`container ${styles.sec}`}>
        <Reveal className={styles.mark}>
          <p className="eyebrow">For you</p>
        </Reveal>
        <RevealTitle className={styles.secTitle} lines={["이런 분들이 오십니다"]} />
        <ul className={styles.forWhomList}>
          {[
            "괜찮은 척하느라 하루가 유난히 길었던 분",
            "퇴근 후에도 머릿속이 쉽게 꺼지지 않는 분",
            "내 마음을 말이 아닌 다른 방법으로 꺼내 보고 싶은 분",
            "그림은 처음이지만 한 번쯤 해 보고 싶었던 분",
          ].map((t, i) => (
            <Reveal as="li" key={t} index={i}>
              {t}
            </Reveal>
          ))}
        </ul>
        <Reveal className={styles.noGrade} index={2}>
          <strong>잘 그릴 필요는 없어요.</strong>
          <span>보고서도, 마감도, 평가도 없습니다. 틀린 붓 터치는 없어요.</span>
        </Reveal>
      </section>

      {/* ── 클래스 ── */}
      <section className={`container ${styles.classes}`}>
        <Reveal className={styles.sectionHead}>
          <div>
            <p className="eyebrow">Class</p>
            <h2>클래스</h2>
          </div>
          <Link href="/class" className="btn btn-ghost btn-sm">
            전체 보기
          </Link>
        </Reveal>
        <Reveal index={1}>
          <ClassPreview />
        </Reveal>
      </section>

      {/* ── 전시실 ── */}
      <section className={`container ${styles.exhibit}`}>
        <Reveal>
          <Link href="/exhibition" className={styles.exhibitCard}>
            <div>
              <p className="eyebrow">Exhibition</p>
              <h2>손끝의 기록</h2>
              <p>긴 복도를 따라 걸으며 아홉 점의 작품을 한 점씩 봅니다. 다 보고 나면 복도 끝 벽에 작은 선물이 있어요.</p>
            </div>
            <span className={styles.arrow} aria-hidden>
              →
            </span>
          </Link>
        </Reveal>
      </section>

      {/* ── 마무리 CTA ── */}
      <section className={`container ${styles.sec}`}>
        <RevealTitle className={styles.secTitle} lines={["오늘의 마음을 가지고 오세요.", "나머지는 물감과 함께 천천히 풀어 가요."]} />
        <Reveal className={styles.closingCta} index={2}>
          <Link href="/class" className="btn btn-key">
            클래스 예약하기 <span className="btn-arrow">→</span>
          </Link>
          <Link href="/exhibition" className="link-line">
            전시실 먼저 둘러보기 →
          </Link>
        </Reveal>
      </section>

      {/* ── 오시는 길 ── */}
      <section className={styles.visit}>
        <Reveal as="h2">오시는 길</Reveal>
        <Reveal index={1}>
          <VisitMap />
        </Reveal>
        <Reveal as="dl" index={2}>
          <div>
            <dt>주소</dt>
            <dd>
              <InfoText info={info} field="address" /> (샘플 주소)
            </dd>
          </div>
          <div>
            <dt>운영</dt>
            <dd>
              <InfoText info={info} field="hours" />
            </dd>
          </div>
          <div>
            <dt>문의</dt>
            <dd>
              <InfoText info={info} field="phone" /> (샘플 번호)
            </dd>
          </div>
          <div>
            <dt>준비물</dt>
            <dd>없음. 앞치마와 모든 재료가 준비되어 있어요. 유화 물감은 옷에 묻으면 잘 지워지지 않으니 편한 옷차림을 권해요.</dd>
          </div>
        </Reveal>
      </section>
    </>
  );
}
