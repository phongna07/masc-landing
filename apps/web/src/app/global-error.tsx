"use client";

import "../index.css";

/** Replaces the whole page when the root layout fails, so translations are not available here. */
export default function GlobalError({ reset }: { error: Error & { digest?: string }; reset: () => void }) {
	return <html lang="vi">
		<body>
			<title>Marketing All-Star Challenge</title>
			<main className="status-page">
				<h1>Đã có lỗi xảy ra</h1>
				<p>Trang chưa thể hiển thị. Vui lòng thử lại sau ít phút.</p>
				<p lang="en">Something went wrong. Please try again in a few minutes.</p>
				<div className="status-page-actions"><button type="button" className="primary-button" onClick={reset}>Thử lại / Try again</button></div>
			</main>
		</body>
	</html>;
}
