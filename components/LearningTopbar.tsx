import CasdoorSignInButton from '@/components/CasdoorSignInButton';
import EmbedModeMarker from '@/components/EmbedModeMarker';

type Section = 'learn' | 'skills';

// 新手学习区、Skill 分享区共用的顶栏。
export default function LearningTopbar({
  signedIn,
  active,
  callbackUrl,
}: {
  signedIn: boolean;
  active: Section;
  callbackUrl: string;
}) {
  return (
    <header className="learnTopbar">
      <EmbedModeMarker />
      <a className="parentBrand learnBrand" href="/">
        OC Kindergarten
      </a>
      <nav aria-label="学习区导航">
        <a className="learnTopbarClassroom" href="/">教室</a>
        <a href="/learn" aria-current={active === 'learn' ? 'page' : undefined}>
          新手学习区
        </a>
        <a href="/skills" aria-current={active === 'skills' ? 'page' : undefined}>
          Skill 分享区
        </a>
        {signedIn ? (
          <a href="/family">我的宝宝团</a>
        ) : (
          <CasdoorSignInButton callbackUrl={callbackUrl} label="登录" className="learnTopbarLogin" />
        )}
      </nav>
    </header>
  );
}
