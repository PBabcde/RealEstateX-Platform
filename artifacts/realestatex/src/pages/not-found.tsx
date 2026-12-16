import { Card, CardContent } from '@/components/ui/card';
import { AlertCircle } from 'lucide-react';
import { Link } from 'wouter';

export default function NotFound() {
  return (
    <div className="min-h-screen w-full flex items-center justify-center bg-gray-50">
      <Card className="w-full max-w-md mx-4">
        <CardContent className="pt-6">
          <div className="flex mb-4 gap-2">
            <AlertCircle className="h-8 w-8 text-red-500" />
            <h1 className="text-2xl font-bold text-gray-900">
              Pagina niet gevonden
            </h1>
          </div>

          <p className="mt-4 text-sm text-gray-600">
            Deze pagina bestaat niet of is verplaatst.
          </p>
          <Link href="/" className="mt-5 inline-flex rounded-lg bg-primary px-4 py-2.5 text-sm font-semibold text-primary-foreground">Terug naar RealEstateX</Link>
        </CardContent>
      </Card>
    </div>
  );
}
