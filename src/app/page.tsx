import Link from "next/link";
import HeroView from "@/components/three/HeroView";
import ClassPreview from "@/components/home/ClassPreview";
import SiteData from "@/components/site/SiteData";
import { getSiteSettings } from "@/lib/queries/public";
import styles from "./home.module.css";

export default async function Home() {
  // 관리자가 저장한 렌더링 설정 (캐시 · 저장하면 갱신)
  const settings = await getSiteSettings();
  return (
    <>
      {/* ── 히어로: 3D 작품 감상실 ── */}
      <section className={styles.hero}>
        <div className={styles.heroText}>
          <p className={styles.heroKicker}>IMPASTO ATELIER · 성수</p>
          <h1>
            화면의 빛에서,
            <br />
            잠시 로그아웃.
          </h1>
          <p className={styles.heroLead}>
            나이프로 물감을 두껍게 쌓는 임파스토 화실입니다.
            <br />
            손끝으로 만든 결 위에 진짜 빛이 내려앉는 걸 봅니다.
          </p>
          <div className={styles.heroCta}>
            <Link href="/class" className="btn">
              클래스 보기
            </Link>
            <Link href="/exhibition" className={`btn btn-ghost ${styles.ghostLight}`}>
              전시실 들어가기
            </Link>
          </div>
        </div>
        <div className={styles.heroStage}>
          <SiteData value={{ settings }}>
            <HeroView />
          </SiteData>
        </div>
      </section>

      {/* ── 공감 ── */}
      <section className={`container ${styles.intro}`}>
        <p className="eyebrow">하루의 빛</p>
        <h2>
          아침엔 휴대폰, 낮엔 모니터, 밤엔 다시 휴대폰.
          <br />
          하루 대부분을 스스로 빛나는 납작한 화면 앞에서 보냅니다.
        </h2>
        <p>
          답장을 쓰고, 숫자를 맞추고, 표정을 정리하는 사이 손은 하루 종일 같은 자리에서 같은 동작만 합니다.
          이곳에서는 화면을 끄고, 손에 무게가 있는 도구를 쥡니다.
        </p>
      </section>

      {/* ── 손끝 → 물감 → 빛 ── */}
      <section className={styles.flowWrap}>
        <div className={`container ${styles.flow}`}>
          <article>
            <span className={styles.flowNo}>01</span>
            <h3>손끝</h3>
            <p>
              나이프를 누르는 힘, 미는 방향, 멈춘 자리. 그날의 손놀림이 고르게 다듬어지지 않은 채 그대로 물감에 옮겨 갑니다.
            </p>
          </article>
          <article>
            <span className={styles.flowNo}>02</span>
            <h3>물감</h3>
            <p>
              말로 정리하기 어려운 것은 굳이 정리하지 않아도 됩니다. 거칠게 밀어낸 자리도, 천천히 덮은 자리도 두께가 되어
              캔버스에 남습니다. 손이 할 일을 마치면 마음 한쪽이 조금 가벼워지기도 합니다.
            </p>
          </article>
          <article>
            <span className={styles.flowNo}>03</span>
            <h3>빛</h3>
            <p>
              마른 물감의 결에 빛이 닿으면 작은 그림자가 생깁니다. 아침과 저녁의 그림이 다르고, 그날의 손놀림은 그렇게 다시
              보이는 기억이 됩니다.
            </p>
          </article>
        </div>
      </section>

      {/* ── 임파스토 ── */}
      <section className={`container ${styles.split}`}>
        <div>
          <p className="eyebrow">Impasto</p>
          <h2>반죽처럼 두껍게</h2>
        </div>
        <div className={styles.splitBody}>
          <p>
            임파스토(impasto)는 이탈리아어로 ‘반죽’입니다. 물감을 몇 밀리미터씩 두껍게 올려 붓과 나이프가 지나간 자리를 입체로
            남기는 유화 기법이에요. 렘브란트는 밝은 곳에만 물감을 두껍게 올려 빛을 강조했고, 반 고흐는 화면 전체의 붓 터치로
            움직임을 남겼습니다.
          </p>
          <p>
            두꺼운 물감은 겉이 먼저 마르고 속은 몇 주에 걸쳐 마릅니다. 그래서 아래층은 얇게, 위로 갈수록 두껍게 올리는
            ‘팻 오버 린(fat over lean)’ 순서를 지킵니다. 수업에서 차근차근 알려 드려요.
          </p>
          <ul className={styles.facts}>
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
          </ul>
        </div>
      </section>

      {/* ── 이런 분께 ── */}
      <section className={`container ${styles.forWhom}`}>
        <h2>이런 분들이 오십니다</h2>
        <ul>
          <li>퇴근 후에도 머릿속이 쉽게 꺼지지 않는 분</li>
          <li>스마트폰 말고 다른 방법으로 쉬어 보고 싶은 분</li>
          <li>그림은 처음이지만 한 번쯤 해 보고 싶었던 분</li>
          <li>두 시간 정도는 온전히 손에만 집중하고 싶은 분</li>
        </ul>
        <p className={styles.noGrade}>잘 그릴 필요는 없습니다. 정답도, 평가도, 마감도 없어요.</p>
      </section>

      {/* ── 클래스 ── */}
      <section className={`container ${styles.classes}`}>
        <div className={styles.sectionHead}>
          <div>
            <p className="eyebrow">Class</p>
            <h2>클래스</h2>
          </div>
          <Link href="/class" className="btn btn-ghost btn-sm">
            전체 보기
          </Link>
        </div>
        <ClassPreview />
      </section>

      {/* ── 전시실 ── */}
      <section className={`container ${styles.exhibit}`}>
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
      </section>

      {/* ── 오시는 길 ── */}
      <section className={`container ${styles.visit}`}>
        <h2>오시는 길</h2>
        <dl>
          <div>
            <dt>주소</dt>
            <dd>서울 성동구 성수이로 00, 2층 (샘플 주소)</dd>
          </div>
          <div>
            <dt>운영</dt>
            <dd>화–일 11:00–21:00 · 월요일 휴무</dd>
          </div>
          <div>
            <dt>준비물</dt>
            <dd>없음. 앞치마와 모든 재료가 준비되어 있어요. 유화 물감은 옷에 묻으면 잘 지워지지 않으니 편한 옷차림을 권해요.</dd>
          </div>
        </dl>
      </section>
    </>
  );
}
