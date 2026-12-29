import { useStatus } from '@/context/status';
import { cn } from '@aiostreams/ui/core/styling';
import { LoadingOverlay, Spinner } from '@aiostreams/ui/loading-spinner';
import { TextGenerateEffect } from '@/components/shared/text-generate-effect';
import { MenuProvider } from '@/context/menu';
import { ConfigureLayout } from './layout';
import { UserDataProvider } from '@/context/userData';
import { SaveProvider } from '@/context/save';
import { LuffyError } from '@aiostreams/ui/shared/luffy-error';
import { ModeProvider } from '@/context/mode';
import { QuickActionsProvider } from '@/context/quick-actions';
import { CommandPaletteProvider } from '@/context/command-palette';
import { ConfigAuthProvider } from '@/context/config-auth';
import { CommandPalette } from '@/components/shared/command-palette';
import { useQueryClient } from '@tanstack/react-query';
import { statusQuery } from '@/lib/queries';

function LoadingOverlayWithLogo({ title }: { title?: string }) {
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-[--background]">
      <div
        className={cn(
          'flex flex-col items-center gap-6 transition-opacity duration-300 ease-out',
          'opacity-100'
        )}
      >
        <Spinner className="w-10 h-10 m-0" />
        {title && (
          <TextGenerateEffect
            words={title || 'Loading...'}
            className="text-2xl"
          />
        )}
      </div>
    </div>
  );
}

function ErrorOverlay({ error }: { error: string | null }) {
  const queryClient = useQueryClient();
  return (
    <LoadingOverlay showSpinner={false}>
      <LuffyError
        title="Something went wrong!"
        reset={() =>
          queryClient.refetchQueries({ queryKey: statusQuery.queryKey })
        }
      >
        <p>{error}</p>
      </LuffyError>
    </LoadingOverlay>
  );
}

function AppContent() {
  const { status, loading, error } = useStatus();

  if (loading) {
    return <LoadingOverlayWithLogo title="Launching. . ." />;
  }

  if (error || !status) {
    return <ErrorOverlay error={error} />;
  }

  return (
    <ConfigAuthProvider>
      <MenuProvider>
        <QuickActionsProvider>
          <CommandPaletteProvider>
            <SaveProvider>
              <ConfigureLayout />
            </SaveProvider>
            <CommandPalette />
          </CommandPaletteProvider>
        </QuickActionsProvider>
      </MenuProvider>
    </ConfigAuthProvider>
  );
}

export default function ConfigurePage() {
  return (
    <UserDataProvider>
      <ModeProvider>
        <AppContent />
      </ModeProvider>
    </UserDataProvider>
  );
}
