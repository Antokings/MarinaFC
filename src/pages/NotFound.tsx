import { Link } from 'react-router-dom'

export default function NotFound() {
  return (
    <section className="grid min-h-[80svh] place-items-center px-5 pt-24 text-center">
      <div>
        <p className="eyebrow">Error 404</p>
        <h1 className="display text-7xl sm:text-9xl">OFFSIDE.</h1>
        <p className="mx-auto mt-5 max-w-md text-lg text-mist">That page is not on the pitch. Head back to the home page and pick up play.</p>
        <Link to="/" className="btn-primary mt-8">BACK TO HOME</Link>
      </div>
    </section>
  )
}
