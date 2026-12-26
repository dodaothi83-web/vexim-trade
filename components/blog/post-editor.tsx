"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useMemo, useRef, useState, useTransition } from "react";

import { deletePostAction, savePostAction } from "@/app/blog-actions";
import { approveDraftAction, reviewDraftAction } from "@/app/crm/content-studio/drafts/actions";
import { BlockEditor } from "@/components/block-editor/block-editor";
import type { Block } from "@/components/block-editor/types";
import { Button } from "@/components/editor-ui/button";
import { Input } from "@/components/editor-ui/input";
import { Label } from "@/components/editor-ui/label";
import { Textarea } from "@/components/editor-ui/textarea";
import { BLOG_CATEGORIES, DEFAULT_BLOG_CATEGORY, getBlogCategory } from "@/lib/blog/blog-categories";
import { slugify } from "@/lib/blog/post-payload";
import { blocksToPlainText } from "@/lib/blog/content-parsers";
import { normalizeBlocksFromStorage } from "@/lib/blog/blocks-from-storage";
import { runSeoChecks, type OtherPostRef, type SeoInput } from "@/lib/blog/seo-check";
import { SeoPanel } from "@/components/blog/seo-panel";
import { useImageDimensions } from "@/hooks/use-image-dimensions";
import { VIEW_BUTTON_CLASS, VIEW_BUTTON_DISABLED_CLASS } from "@/lib/blog/view-button";
import { BLOG_IMAGE_ACCEPT, BLOG_IMAGE_HINT, blogImageProblem } from "@/lib/blog/image-limits";
import type { GateStep } from "@/lib/content-studio/editorial-rules";
import type { Post, PostStatus } from "@/lib/types";

const MIN_PUBLISH_LENGTH = 50;

interface PostEditorProps {
  post: Post | null;
  /** Ngành hàng đang đăng (để gắn bài với ngành; thư Market Brief gửi đúng người mua ngành đó). */
  productCategories?: Array<{ id: string; name: string }>;
  /** Các bài khác trong mục, để kiểm tra trùng chủ đề */
  otherPosts: OtherPostRef[];
}

/** Trạng thái form ban đầu: lấy từ bài đã lưu, hoặc rỗng khi viết bài mới. */
function initialStateOf(post: Post | null) {
  return {
    title: post?.title ?? "",
    slug: post?.slug ?? "",
    excerpt: post?.excerpt ?? "",
    category: post?.category ?? DEFAULT_BLOG_CATEGORY,
    featuredImage: post?.featured_image ?? "",
    featuredImageAlt: post?.featured_image_alt ?? "",
    metaTitle: post?.meta_title ?? "",
    metaDescription: post?.meta_description ?? "",
    focusKeyword: post?.focus_keyword ?? "",
    authorName: post?.author_name ?? "",
    reviewerName: post?.reviewer_name ?? "",
    status: (post?.status ?? "draft") as PostStatus,
    relatedCategories: post?.related_categories ?? [],
  };
}

export function PostEditor({ post, otherPosts, productCategories = [] }: PostEditorProps) {
  const router = useRouter();
  const [isPending, startTransition] = useTransition();
  const [message, setMessage] = useState<{ kind: "ok" | "error"; text: string; next?: GateStep } | null>(null);
  const [step, setStep] = useState<string | null>(null);
  const [postId, setPostId] = useState<string | null>(post?.id ?? null);

  const initial = useMemo(() => initialStateOf(post), [post]);
  // Khối nội dung chỉ đọc một lần khi mở trang; sau đó BlockEditor tự quản lý
  const [initialBlocks] = useState<Block[]>(() => normalizeBlocksFromStorage(post?.content));

  const [title, setTitle] = useState(initial.title);
  const [slug, setSlug] = useState(initial.slug);
  const [slugTouched, setSlugTouched] = useState(Boolean(post));
  const [excerpt, setExcerpt] = useState(initial.excerpt);
  const [category, setCategory] = useState(initial.category);
  const [featuredImage, setFeaturedImage] = useState(initial.featuredImage);
  const [featuredImageAlt, setFeaturedImageAlt] = useState(initial.featuredImageAlt);
  const [metaTitle, setMetaTitle] = useState(initial.metaTitle);
  const [metaDescription, setMetaDescription] = useState(initial.metaDescription);
  const [focusKeyword, setFocusKeyword] = useState(initial.focusKeyword);
  const [authorName, setAuthorName] = useState(initial.authorName);
  const [reviewerName, setReviewerName] = useState(initial.reviewerName);
  const [status, setStatus] = useState<PostStatus>(initial.status);
  const [relatedCategories, setRelatedCategories] = useState<string[]>(initial.relatedCategories);
  const [uploadingCover, setUploadingCover] = useState(false);
  const coverInputRef = useRef<HTMLInputElement>(null);
  const [blocks, setBlocks] = useState<Block[]>(initialBlocks);

  const plainLength = useMemo(() => blocksToPlainText(blocks).trim().length, [blocks]);

  // Kiểm tra SEO: chờ 400ms sau khi ngừng gõ rồi mới tính lại
  const coverDimensions = useImageDimensions(featuredImage || null);
  const seoInput = useMemo<Omit<SeoInput, "now">>(
    () => ({
      title,
      metaTitle,
      metaDescription,
      excerpt,
      slug: slugTouched ? slug : slugify(title),
      focusKeyword,
      featuredImage,
      featuredImageAlt,
      coverWidth: coverDimensions?.width ?? null,
      blocks,
      published: status === "published",
      updatedAt: post?.updated_at ?? null,
      currentId: postId,
      // So trùng chủ đề trong cùng mục: bài tiếng Việt không bị so với bài News tiếng Anh.
      otherPosts: otherPosts.filter((ref) => !ref.category || ref.category === category),
      authorName,
      reviewerName,
    }),
    [title, metaTitle, metaDescription, excerpt, slug, slugTouched, focusKeyword, featuredImage, featuredImageAlt, coverDimensions, blocks, status, post, postId, otherPosts, category, authorName, reviewerName],
  );
  const [debouncedSeo, setDebouncedSeo] = useState(seoInput);
  useEffect(() => {
    const timer = window.setTimeout(() => setDebouncedSeo(seoInput), 400);
    return () => window.clearTimeout(timer);
  }, [seoInput]);
  const seoReport = useMemo(() => runSeoChecks({ ...debouncedSeo, now: new Date() }), [debouncedSeo]);

  const handleTitleChange = (value: string) => {
    setTitle(value);
    if (!slugTouched) setSlug(slugify(value));
  };

  const buildBody = (nextStatus: PostStatus) => ({
    title,
    slug: slugTouched ? slug : slugify(title),
    excerpt,
    category,
    content: blocks,
    featured_image: featuredImage,
    featured_image_alt: featuredImageAlt,
    meta_title: metaTitle,
    meta_description: metaDescription,
    focus_keyword: focusKeyword,
    author_name: authorName,
    reviewer_name: reviewerName,
    ...(productCategories.length ? { related_categories: relatedCategories } : {}),
    status: nextStatus,
  });

  const save = (nextStatus: PostStatus) => {
    setMessage(null);
    if (nextStatus === "published" && plainLength < MIN_PUBLISH_LENGTH) {
      setMessage({
        kind: "error",
        text: `Nội dung quá ngắn để xuất bản (cần tối thiểu ${MIN_PUBLISH_LENGTH} ký tự)`,
      });
      return;
    }
    startTransition(async () => {
      const result = await savePostAction(postId, buildBody(nextStatus));
      if (!result.ok) {
        setMessage({ kind: "error", text: result.message, next: result.next });
        return;
      }
      setStatus(result.post.status);
      setSlug(result.post.slug);
      setMessage({
        kind: "ok",
        text: result.post.status === "published" ? "Đã xuất bản bài viết." : "Đã lưu bản nháp.",
      });
      if (!postId) {
        setPostId(result.post.id);
        router.replace(`/crm/posts/${result.post.id}`);
      }
    });
  };

  /** Bài do AI soạn: lưu nội dung đang mở rồi kiểm tra đúng nội dung đó. */
  const saveAndReview = () => {
    if (!postId) return;
    setMessage(null);
    startTransition(async () => {
      try {
        setStep("Đang lưu…");
        const saved = await savePostAction(postId, buildBody("draft"));
        if (!saved.ok) { setMessage({ kind: "error", text: saved.message }); return; }
        setStatus(saved.post.status);
        setSlug(saved.post.slug);
        setStep("Đang kiểm tra, mất khoảng một phút…");
        const review = await reviewDraftAction(postId);
        setMessage(review.ok
          ? { kind: review.next === "approve" ? "ok" : "error", text: review.message, next: review.next }
          : { kind: "error", text: review.message, next: "review" });
      } catch {
        setMessage({ kind: "error", text: "Mất kết nối khi đang kiểm tra. Tải lại trang để xem kết quả." });
      } finally {
        setStep(null);
      }
    });
  };

  /** Người duyệt xác nhận nội dung vừa kiểm tra rồi đăng. Máy chủ vẫn đối chiếu lại trước khi đăng. */
  const approveAndPublish = () => {
    if (!postId) return;
    setMessage(null);
    startTransition(async () => {
      try {
        setStep("Đang xuất bản…");
        const approved = await approveDraftAction(postId);
        if (!approved.ok) { setMessage({ kind: "error", text: approved.message, next: "review" }); return; }
        const result = await savePostAction(postId, buildBody("published"));
        if (!result.ok) { setMessage({ kind: "error", text: result.message, next: result.next }); return; }
        setStatus(result.post.status);
        setSlug(result.post.slug);
        setMessage({ kind: "ok", text: "Đã xuất bản bài viết." });
        router.refresh();
      } catch {
        setMessage({ kind: "error", text: "Mất kết nối khi đang xuất bản. Tải lại trang để xem trạng thái bài." });
      } finally {
        setStep(null);
      }
    });
  };

  const remove = () => {
    if (!postId) return;
    if (!window.confirm("Xóa bài viết này? Hành động không thể hoàn tác.")) return;
    startTransition(async () => {
      const result = await deletePostAction(postId);
      if (!result.ok) {
        setMessage({ kind: "error", text: result.message });
        return;
      }
      router.push("/crm/posts");
      router.refresh();
    });
  };

  const uploadCover = async (file: File) => {
    setMessage(null);
    const problem = blogImageProblem(file);
    if (problem) {
      setMessage({ kind: "error", text: problem });
      if (coverInputRef.current) coverInputRef.current.value = "";
      return;
    }
    setUploadingCover(true);
    try {
      const formData = new FormData();
      formData.append("file", file);
      const res = await fetch("/api/upload-image", { method: "POST", body: formData });
      const data = (await res.json().catch(() => ({}))) as { url?: string; error?: string };
      if (!res.ok || !data.url) {
        setMessage({ kind: "error", text: data.error || "Không tải được ảnh lên." });
        return;
      }
      setFeaturedImage(data.url);
      if (!featuredImageAlt) setFeaturedImageAlt(title);
    } catch {
      setMessage({ kind: "error", text: "Mất kết nối khi tải ảnh. Vui lòng thử lại." });
    } finally {
      setUploadingCover(false);
      if (coverInputRef.current) coverInputRef.current.value = "";
    }
  };

  const titleLength = (metaTitle || title).length;
  const descriptionLength = (metaDescription || excerpt).length;

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <Link href="/crm/posts" className="text-[13px] font-semibold text-ink-500 hover:text-ink-900">
          ← Danh sách bài viết
        </Link>
        <div className="flex flex-wrap items-center gap-2">
          {postId && (
            <Button type="button" variant="outline" onClick={remove} disabled={isPending}>
              Xóa
            </Button>
          )}
          {status === "published" && post?.slug ? (
            <a
              href={`${getBlogCategory(post.category)?.basePath ?? "/blog"}/${post.slug}`}
              target="_blank"
              rel="noopener noreferrer"
              className={VIEW_BUTTON_CLASS}
            >
              Xem
            </a>
          ) : (
            <span title="Xuất bản bài để xem trên trang công khai" className={VIEW_BUTTON_DISABLED_CLASS}>
              Xem
            </span>
          )}
          <Button type="button" variant="outline" onClick={() => save("draft")} disabled={isPending}>
            Lưu nháp
          </Button>
          <Button type="button" onClick={() => save("published")} disabled={isPending}>
            {status === "published" ? "Cập nhật" : "Xuất bản"}
          </Button>
        </div>
      </div>

      {step && <p role="status" className="rounded-md border border-ink-200 bg-white px-3 py-2 text-[13px] text-ink-700">{step}</p>}
      {message && (
        <div
          role="status"
          className={
            message.kind === "ok"
              ? "rounded-md border border-brand-600/30 bg-brand-600/5 px-3 py-2 text-[13px] text-brand-700"
              : "rounded-md border border-red-600/30 bg-red-600/5 px-3 py-2 text-[13px] text-red-600"
          }
        >
          <p>{message.text}</p>
          {message.next && (
            <div className="mt-2 flex flex-wrap items-center gap-3">
              {message.next === "review" && (
                <Button type="button" onClick={saveAndReview} disabled={isPending}>
                  {status === "published" ? "Chuyển về nháp và kiểm tra lại" : "Lưu và kiểm tra lại"}
                </Button>
              )}
              {message.next === "approve" && (
                <Button type="button" onClick={approveAndPublish} disabled={isPending}>Duyệt và xuất bản</Button>
              )}
              {message.next !== "review" && (
                <a href="#kiem-tra-bai" className="font-semibold underline underline-offset-2">Xem kết quả kiểm tra</a>
              )}
            </div>
          )}
        </div>
      )}

      <div className="grid gap-5 lg:grid-cols-[minmax(0,1fr)_300px]">
        <div className="space-y-5">
          <section className="card space-y-4 p-5">
            <div>
              <Label htmlFor="post-title">Tiêu đề</Label>
              <Input
                id="post-title"
                value={title}
                onChange={(e) => handleTitleChange(e.target.value)}
                placeholder="Tiêu đề bài viết"
                className="mt-1 text-lg font-semibold"
              />
            </div>
            <div>
              <Label htmlFor="post-excerpt">Mô tả ngắn</Label>
              <Textarea
                id="post-excerpt"
                value={excerpt}
                onChange={(e) => setExcerpt(e.target.value)}
                rows={2}
                placeholder="Một hai câu tóm tắt bài viết, hiển thị ở trang danh sách"
                className="mt-1"
              />
            </div>
          </section>

          <section className="card p-5">
            <BlockEditor value={initialBlocks} onChange={setBlocks} />
          </section>
        </div>

        <aside className="space-y-5">
          <section className="card space-y-4 p-4">
            <h2 className="text-[13px] font-bold uppercase tracking-wide text-ink-500">Kiểm tra SEO</h2>
            <SeoPanel report={seoReport} />
          </section>

          <section className="card space-y-4 p-4">
            <h2 className="text-[13px] font-bold uppercase tracking-wide text-ink-500">Xuất bản</h2>
            <div>
              <Label htmlFor="post-category">Mục</Label>
              <select
                id="post-category"
                value={category}
                onChange={(e) => setCategory(e.target.value)}
                className="mt-1 h-9 w-full rounded-md border border-ink-300 bg-white px-2 text-[13px]"
              >
                {BLOG_CATEGORIES.map((c) => (
                  <option key={c.slug} value={c.slug}>
                    {c.label}
                  </option>
                ))}
              </select>
            </div>
            {productCategories.length > 0 && getBlogCategory(category)?.inBuyerDigest !== false && <fieldset>
              <legend className="text-[12px] font-semibold text-ink-700">Ngành hàng liên quan</legend>
              <p className="mt-0.5 text-[11px] leading-4 text-ink-500">Bài được gửi trong thư Market Brief tới người mua chọn ngành này.</p>
              <div className="mt-2 flex flex-wrap gap-1.5">
                {productCategories.map((c) => {
                  const on = relatedCategories.includes(c.id);
                  return <button key={c.id} type="button" aria-pressed={on}
                    onClick={() => setRelatedCategories(on ? relatedCategories.filter((id) => id !== c.id) : [...relatedCategories, c.id])}
                    className={`rounded-full border px-2.5 py-1 text-[12px] font-semibold ${on ? "border-brand-700 bg-brand-50 text-brand-900" : "border-ink-200 text-ink-700 hover:bg-ink-50"}`}>{c.name}</button>;
                })}
              </div>
            </fieldset>}
            <div>
              <Label htmlFor="post-author">Tác giả</Label>
              <Input
                id="post-author"
                value={authorName}
                onChange={(e) => setAuthorName(e.target.value)}
                placeholder="Để trống sẽ hiển thị Vexim Trade"
                className="mt-1 h-8 text-[12px]"
              />
            </div>
            <div>
              <Label htmlFor="post-reviewer">Người kiểm duyệt (tùy chọn)</Label>
              <Input
                id="post-reviewer"
                value={reviewerName}
                onChange={(e) => setReviewerName(e.target.value)}
                placeholder="Người đã rà soát nội dung chuyên môn"
                className="mt-1 h-8 text-[12px]"
              />
            </div>
            <div>
              <Label htmlFor="post-slug">Đường dẫn</Label>
              <div className="mt-1 flex items-center gap-1 text-[12px] text-ink-500">
                <span>{getBlogCategory(category)?.basePath ?? "/blog"}/</span>
                <Input
                  id="post-slug"
                  value={slugTouched ? slug : slugify(title)}
                  onChange={(e) => {
                    setSlugTouched(true);
                    setSlug(e.target.value);
                  }}
                  className="h-8 text-[12px]"
                />
              </div>
            </div>
            <p className="text-[12px] text-ink-500">
              Trạng thái hiện tại: <strong className="text-ink-900">{status === "published" ? "Đã xuất bản" : "Bản nháp"}</strong>
              {" · "}Nội dung {plainLength} ký tự
            </p>
          </section>

          <section className="card space-y-4 p-4">
            <h2 className="text-[13px] font-bold uppercase tracking-wide text-ink-500">Ảnh bìa</h2>
            <p className="text-[12px] text-ink-500">Ảnh nên có tỷ lệ 4:3, kích thước khuyến nghị 1200 × 900 px.</p>
            {featuredImage ? (
              <div className="space-y-2">
                {/* Xem trước ảnh bìa */}
                <img src={featuredImage} alt={featuredImageAlt} className="w-full rounded-md border border-ink-200 object-cover" />
                <div className="flex gap-2">
                  <Button type="button" variant="outline" className="h-8 text-[12px]" onClick={() => coverInputRef.current?.click()} disabled={uploadingCover}>
                    {uploadingCover ? "Đang tải…" : "Đổi ảnh"}
                  </Button>
                  <Button type="button" variant="ghost" className="h-8 text-[12px]" onClick={() => setFeaturedImage("")} disabled={uploadingCover}>
                    Gỡ ảnh
                  </Button>
                </div>
              </div>
            ) : (
              <button
                type="button"
                onClick={() => coverInputRef.current?.click()}
                disabled={uploadingCover}
                className="flex w-full flex-col items-center justify-center rounded-md border border-dashed border-ink-300 px-4 py-8 text-center text-[13px] text-ink-500 hover:border-ink-500 hover:text-ink-800 disabled:opacity-60"
              >
                <span className="font-semibold text-ink-800">{uploadingCover ? "Đang tải ảnh…" : "Tải ảnh bìa lên"}</span>
                <span className="mt-1 text-[12px]">{BLOG_IMAGE_HINT}</span>
              </button>
            )}
            <input
              ref={coverInputRef}
              type="file"
              accept={BLOG_IMAGE_ACCEPT}
              className="hidden"
              onChange={(e) => {
                const file = e.target.files?.[0];
                if (file) void uploadCover(file);
              }}
            />
            <div>
              <Label htmlFor="post-image-alt">Mô tả ảnh (alt)</Label>
              <Input
                id="post-image-alt"
                value={featuredImageAlt}
                onChange={(e) => setFeaturedImageAlt(e.target.value)}
                placeholder="Mô tả ngắn cho người khiếm thị và công cụ tìm kiếm"
                className="mt-1 h-8 text-[12px]"
              />
            </div>
          </section>

          <section className="card space-y-4 p-4">
            <h2 className="text-[13px] font-bold uppercase tracking-wide text-ink-500">Tìm kiếm (SEO)</h2>
            <div>
              <Label htmlFor="post-focus">Từ khóa chính</Label>
              <Input
                id="post-focus"
                value={focusKeyword}
                onChange={(e) => setFocusKeyword(e.target.value)}
                className="mt-1 h-8 text-[12px]"
              />
            </div>
            <div>
              <Label htmlFor="post-meta-title">Meta title</Label>
              <Input
                id="post-meta-title"
                value={metaTitle}
                onChange={(e) => setMetaTitle(e.target.value)}
                placeholder="Để trống sẽ dùng tiêu đề bài"
                className="mt-1 h-8 text-[12px]"
              />
              <p className={`mt-1 text-[11px] ${titleLength > 60 ? "text-red-600" : "text-ink-400"}`}>{titleLength}/60 ký tự</p>
            </div>
            <div>
              <Label htmlFor="post-meta-desc">Meta description</Label>
              <Textarea
                id="post-meta-desc"
                value={metaDescription}
                onChange={(e) => setMetaDescription(e.target.value)}
                rows={3}
                placeholder="Để trống sẽ dùng mô tả ngắn"
                className="mt-1 text-[12px]"
              />
              <p className={`mt-1 text-[11px] ${descriptionLength > 160 ? "text-red-600" : "text-ink-400"}`}>
                {descriptionLength}/160 ký tự
              </p>
            </div>
          </section>

          {postId && (
            <Link prefetch={false} href={`${getBlogCategory(category)?.basePath ?? "/blog"}/${slug}`} target="_blank" className="block text-center text-[13px] font-semibold text-brand-700 hover:underline">
              Xem trang công khai
            </Link>
          )}
        </aside>
      </div>
    </div>
  );
}
