import HomeClient from "./HomeClient"
import { buildPageMetadata } from "@/lib/seo"
import { getAvailableCategory, getCatalogSearchItem } from "@/module/tool/metadata"

export const metadata = buildPageMetadata({ title: "Browser Tools for PDFs, Images and Text", description: "Merge PDFs, resize photos, compare text or convert units. Work with files directly in your browser.", canonicalPath: "/" })

/* Home is the individual utility catalog only: no task, guide or workflow cards. */
export default function HomePage() {
  const toolItem = getCatalogSearchItem()
  const categoryItem = getAvailableCategory()

  return (
      <div className="home-page space-y-6">
        <section aria-labelledby="home-hero-title" data-home-hero className="home-hero space-y-1 rounded-xl px-5 py-4 sm:px-8 sm:py-5">
          <h1 id="home-hero-title" className="text-2xl font-semibold sm:text-3xl">
            Browser utilities for files, text and numbers
          </h1>
          <p className="text-base">
            Merge PDFs, resize images, count words and convert units. PDF and image files are processed in your browser and are not uploaded.
          </p>
        </section>

        <HomeClient toolItem={toolItem} categoryItem={categoryItem} />
      </div>
  )
}
