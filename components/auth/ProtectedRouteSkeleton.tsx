export function ProtectedRouteSkeleton() {
  return (
    <div className="bg-pastel-mesh min-h-screen px-4 py-8 sm:px-6 lg:px-10">
      <div className="mx-auto max-w-6xl space-y-6 animate-pulse">
        <div className="h-14 rounded-full bg-[#FFFDF9]/80" />
        <div className="h-44 rounded-[2rem] bg-[#FFFDF9]/80" />
        <div className="grid gap-6 lg:grid-cols-12">
          <div className="h-64 rounded-[2rem] bg-[#FFFDF9]/80 lg:col-span-7" />
          <div className="h-64 rounded-[2rem] bg-[#FFFDF9]/80 lg:col-span-5" />
        </div>
      </div>
    </div>
  );
}
