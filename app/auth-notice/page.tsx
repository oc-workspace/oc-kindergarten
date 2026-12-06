export const dynamic = 'force-dynamic';

const MESSAGES: Record<string, { title: string; body: string }> = {
  email_taken: {
    title: '这个邮箱已经有账号了',
    body: '你用的这个邮箱，之前已经用另一种方式（例如 Google 或邮箱密码）登录过 AI 幼儿园。请回到登录页，用原来的方式登录。如果想不起来是哪种方式，可以点首页的「告诉老师」反馈。',
  },
};

/** 登录被拦下时的说明页 */
export default function AuthNoticePage({ searchParams }: { searchParams: { reason?: string } }) {
  const message = MESSAGES[searchParams.reason ?? ''] ?? {
    title: '登录没有完成',
    body: '请回到首页重新登录。如果一直不行，可以点首页的「告诉老师」反馈。',
  };
  return (
    <main className="familyShell">
      <a className="parentBrand familyBrand" href="/">OC Kindergarten</a>
      <section className="familySection">
        <h1>{message.title}</h1>
        <p>{message.body}</p>
        <p>
          <a className="parentPrimaryAction" href="/">回到首页</a>
        </p>
      </section>
    </main>
  );
}
