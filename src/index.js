// ===== 工具函数 =====
const json = (data, status = 200) =>
  new Response(JSON.stringify(data), {
    status,
    headers: { "content-type": "application/json; charset=utf-8" },
  });

const html = (body, status = 200) =>
  new Response(body, {
    status,
    headers: { "content-type": "text/html; charset=utf-8" },
  });

const page = (title, content) => `<!DOCTYPE html>
<html lang="zh-CN">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>${title}</title>
<style>
  body{font-family:system-ui,sans-serif;max-width:800px;margin:0 auto;padding:20px;background:#f6f7f9;color:#222}
  a{color:#2563eb;text-decoration:none}
  .card{background:#fff;border-radius:10px;padding:16px;margin:12px 0;box-shadow:0 1px 3px rgba(0,0,0,.08)}
  input,textarea{width:100%;box-sizing:border-box;padding:10px;margin:6px 0;border:1px solid #ddd;border-radius:6px;font-size:14px}
  button{padding:10px 18px;border:0;border-radius:6px;background:#2563eb;color:#fff;cursor:pointer;font-size:14px}
  button.danger{background:#dc2626}
  .muted{color:#888;font-size:13px}
  nav{margin-bottom:16px}
</style>
</head>
<body>
<nav><a href="/">首页</a> · <a href="/admin">管理控制台</a></nav>
${content}
</body>
</html>`;

// ===== 帖子存取 =====
async function getPosts(env) {
  const raw = await env.COMMUNITY_KV.get("posts");
  return raw ? JSON.parse(raw) : [];
}

async function savePosts(env, posts) {
  await env.COMMUNITY_KV.put("posts", JSON.stringify(posts));
}

// ===== 路由处理 =====
export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    const path = url.pathname;

    // 首页：发帖 + 列表
    if (path === "/" && request.method === "GET") {
      const posts = await getPosts(env);
      const list = posts
        .slice()
        .reverse()
        .map(
          (p) => `<div class="card">
            <a href="/post/${p.id}"><strong>${escapeHtml(p.title)}</strong></a>
            <div class="muted">${new Date(p.createdAt).toLocaleString()} · ${p.replies?.length || 0} 条回复</div>
          </div>`
        )
        .join("");

      return html(
        page(
          "社区",
          `<h1>社区</h1>
           <form method="POST" action="/post" class="card">
             <input name="title" placeholder="标题" required>
             <textarea name="content" placeholder="内容" rows="4" required></textarea>
             <button type="submit">发布</button>
           </form>
           ${list || '<p class="muted">还没有帖子，来发第一帖吧。</p>'}`
        )
      );
    }

    // 发帖
    if (path === "/post" && request.method === "POST") {
      const form = await request.formData();
      const title = (form.get("title") || "").toString().trim();
      const content = (form.get("content") || "").toString().trim();
      if (!title || !content) return json({ error: "标题和内容不能为空" }, 400);

      const posts = await getPosts(env);
      posts.push({
        id: crypto.randomUUID(),
        title,
        content,
        createdAt: Date.now(),
        replies: [],
      });
      await savePosts(env, posts);
      return Response.redirect(url.origin + "/", 303);
    }

    // 帖子详情
    const postMatch = path.match(/^\/post\/([^/]+)$/);
    if (postMatch && request.method === "GET") {
      const posts = await getPosts(env);
      const post = posts.find((p) => p.id === postMatch[1]);
      if (!post) return html(page("未找到", "<p>帖子不存在。</p>"), 404);

      const replies = (post.replies || [])
        .map(
          (r) => `<div class="card">
            <div>${escapeHtml(r.content)}</div>
            <div class="muted">${new Date(r.createdAt).toLocaleString()}</div>
          </div>`
        )
        .join("");

      return html(
        page(
          post.title,
          `<div class="card">
             <h2>${escapeHtml(post.title)}</h2>
             <p>${escapeHtml(post.content).replace(/\n/g, "<br>")}</p>
             <div class="muted">${new Date(post.createdAt).toLocaleString()}</div>
           </div>
           <h3>回复</h3>
           ${replies || '<p class="muted">暂无回复。</p>'}
           <form method="POST" action="/reply/${post.id}" class="card">
             <textarea name="content" placeholder="写下你的回复" rows="3" required></textarea>
             <button type="submit">回复</button>
           </form>`
        )
      );
    }

    // 回复
    const replyMatch = path.match(/^\/reply\/([^/]+)$/);
    if (replyMatch && request.method === "POST") {
      const form = await request.formData();
      const content = (form.get("content") || "").toString().trim();
      if (!content) return json({ error: "回复不能为空" }, 400);

      const posts = await getPosts(env);
      const post = posts.find((p) => p.id === replyMatch[1]);
      if (!post) return html(page("未找到", "<p>帖子不存在。</p>"), 404);

      post.replies = post.replies || [];
      post.replies.push({ id: crypto.randomUUID(), content, createdAt: Date.now() });
      await savePosts(env, posts);
      return Response.redirect(url.origin + "/post/" + post.id, 303);
    }

    // ===== 管理控制台 =====
    if (path === "/admin" && request.method === "GET") {
      const posts = await getPosts(env);
      const rows = posts
        .slice()
        .reverse()
        .map(
          (p) => `<tr>
            <td><a href="/post/${p.id}">${escapeHtml(p.title)}</a></td>
            <td>${new Date(p.createdAt).toLocaleString()}</td>
            <td>${p.replies?.length || 0}</td>
            <td>
              <form method="POST" action="/admin/delete/${p.id}" style="display:inline">
                <button class="danger" type="submit">删除</button>
              </form>
            </td>
          </tr>`
        )
        .join("");

      return html(
        page(
          "管理控制台",
          `<h1>管理控制台</h1>
           <div class="card">
             <strong>统计</strong>
             <p>帖子总数：${posts.length} · 回复总数：${posts.reduce((s, p) => s + (p.replies?.length || 0), 0)}</p>
           </div>
           <div class="card">
             <form method="POST" action="/admin/delete-all">
               <button class="danger" type="submit">清空所有帖子</button>
             </form>
           </div>
           <table style="width:100%;border-collapse:collapse">
             <tr><th align="left">标题</th><th align="left">时间</th><th align="left">回复</th><th></th></tr>
             ${rows || '<tr><td colspan="4" class="muted">暂无帖子</td></tr>'}
           </table>`
        )
      );
    }

    // 删除单帖（需密码）
    const delMatch = path.match(/^\/admin\/delete\/([^/]+)$/);
    if (delMatch && request.method === "POST") {
      const form = await request.formData();
      const pwd = form.get("password")?.toString();
      if (pwd !== env.ADMIN_PASSWORD) return json({ error: "密码错误" }, 403);

      let posts = await getPosts(env);
      posts = posts.filter((p) => p.id !== delMatch[1]);
      await savePosts(env, posts);
      return Response.redirect(url.origin + "/admin", 303);
    }

    // 清空所有
    if (path === "/admin/delete-all" && request.method === "POST") {
      const form = await request.formData();
      const pwd = form.get("password")?.toString();
      if (pwd !== env.ADMIN_PASSWORD) return json({ error: "密码错误" }, 403);

      await savePosts(env, []);
      return Response.redirect(url.origin + "/admin", 303);
    }

    return html(page("404", "<p>页面不存在。</p>"), 404);
  },
};

// 转义，防止 XSS
function escapeHtml(s) {
  return String(s)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}