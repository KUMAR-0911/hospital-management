import Image from 'next/image'
export function Brand() {
  return (
    <div className="brand">
      <Image unoptimized src="/heart.svg" width={44} height={44} alt="" />
      Careway
    </div>
  )
}
