import { useStatus } from '@/context/status';
import { useUserData } from '@/context/userData';
import { useState, useEffect } from 'react';
import {
  ServiceCapability,
  ServiceId,
} from '../../../../../../core/src/utils/constants';
import { SERVICE_GROUPS } from '@/lib/services';
import { ServiceLogo } from '../../../shared/service-logo';
import { restrictToVerticalAxis } from '@dnd-kit/modifiers';
import {
  arrayMove,
  SortableContext,
  verticalListSortingStrategy,
  useSortable,
} from '@dnd-kit/sortable';
import { CSS } from '@dnd-kit/utilities';
import {
  DndContext,
  useSensors,
  PointerSensor,
  TouchSensor,
  useSensor,
} from '@dnd-kit/core';
import { Button, IconButton } from '@aiostreams/ui/button';
import { FiSettings, FiSearch } from 'react-icons/fi';
import { TextInput } from '@aiostreams/ui/text-input';
import { cn } from '@aiostreams/ui/core/styling';
import { Switch } from '@aiostreams/ui/switch';
import { Modal } from '@aiostreams/ui/modal';
import { Alert } from '@aiostreams/ui/alert';
import TemplateOption, {
  EndpointTestSummary,
  type EndpointTestResult,
} from '../../../shared/template-option';
import MarkdownLite from '../../../shared/markdown-lite';
import { Tooltip } from '@aiostreams/ui/tooltip';
import { BiTestTube } from 'react-icons/bi';
import type {
  QbittorrentTest,
  StatusResponse,
  UserData,
} from '@aiostreams/core';
import { api } from '@/lib/api';

type ConfiguredService = Exclude<UserData['services'], undefined>[number];
type CapabilityToggles = NonNullable<ConfiguredService['capabilities']>;

const CAPABILITY_BADGE: Record<ServiceCapability, string> = {
  torrents:
    'bg-purple-100 text-purple-700 dark:bg-purple-900/30 dark:text-purple-400',
  usenet: 'bg-blue-100 text-blue-700 dark:bg-blue-500/30 dark:text-blue-400',
};

const CAPABILITY_FILTER: Record<ServiceCapability, string> = {
  torrents:
    'bg-purple-100 text-purple-700 border-purple-300 dark:bg-purple-900/40 dark:text-purple-300 dark:border-purple-700',
  usenet:
    'bg-blue-100 text-blue-700 border-blue-300 dark:bg-blue-500/40 dark:text-blue-300 dark:border-blue-500',
};

export function StreamServices() {
  const { status } = useStatus();
  if (!status) return null;
  const { setUserData, userData } = useUserData();
  const [modalOpen, setModalOpen] = useState(false);
  const [modalService, setModalService] = useState<ServiceId | null>(null);
  const [modalValues, setModalValues] = useState<Record<string, any>>({});
  const [modalCapabilities, setModalCapabilities] = useState<
    CapabilityToggles | undefined
  >();
  const [isDragging, setIsDragging] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [categoryFilter, setCategoryFilter] = useState<
    'all' | ServiceCapability
  >('all');

  function handleDragEnd(event: any) {
    const { active, over } = event;
    if (!over) return;
    if (active.id !== over.id) {
      setUserData((prev) => {
        const services = prev.services ?? [];
        const oldIndex = services.findIndex((s) => s.id === active.id);
        const newIndex = services.findIndex((s) => s.id === over.id);
        const newServices = arrayMove(services, oldIndex, newIndex);
        return { ...prev, services: newServices };
      });
    }
    setIsDragging(false);
  }

  function handleDragStart() {
    setIsDragging(true);
  }

  const handleServiceClick = (service: ServiceId) => {
    setModalService(service);
    const svc = userData.services?.find((s) => s.id === service);
    setModalValues(svc?.credentials || {});
    setModalCapabilities(svc?.capabilities);
    setModalOpen(true);
  };

  const handleModalClose = () => {
    setModalOpen(false);
    setModalService(null);
    setModalValues({});
    setModalCapabilities(undefined);
  };

  const handleModalSubmit = (
    values: Record<string, any>,
    capabilities: CapabilityToggles | undefined
  ) => {
    setUserData((prev) => {
      const newUserData = { ...prev };
      newUserData.services = (newUserData.services ?? []).map((service) => {
        if (service.id === modalService) {
          return {
            ...service,
            enabled: true,
            credentials: values,
            capabilities,
          };
        }
        return service;
      });
      return newUserData;
    });
    handleModalClose();
  };

  useEffect(() => {
    const allServiceIds: ServiceId[] = Object.keys(
      status.settings.services
    ) as ServiceId[];
    const currentServices = userData.services ?? [];
    let filtered = currentServices.filter((s) => allServiceIds.includes(s.id));
    const missing = allServiceIds.filter(
      (id) => !filtered.some((s) => s.id === id)
    );
    if (missing.length > 0 || filtered.length !== currentServices.length) {
      const toAdd = missing.map((id) => ({
        id,
        enabled: false,
        credentials: {},
      }));
      setUserData((prev: any) => ({
        ...prev,
        services: [...filtered, ...toAdd],
      }));
    }
  }, [status.settings.services, userData.services]);

  const sensors = useSensors(
    useSensor(PointerSensor),
    useSensor(TouchSensor, {
      activationConstraint: { delay: 150, tolerance: 8 },
    })
  );

  useEffect(() => {
    function preventTouchMove(e: TouchEvent) {
      if (isDragging) e.preventDefault();
    }
    function handleDragEndDoc() {
      setIsDragging(false);
    }
    if (isDragging) {
      document.body.addEventListener('touchmove', preventTouchMove, {
        passive: false,
      });
      document.addEventListener('pointerup', handleDragEndDoc);
      document.addEventListener('touchend', handleDragEndDoc);
    } else {
      document.body.removeEventListener('touchmove', preventTouchMove);
    }
    return () => {
      document.body.removeEventListener('touchmove', preventTouchMove);
      document.removeEventListener('pointerup', handleDragEndDoc);
      document.removeEventListener('touchend', handleDragEndDoc);
    };
  }, [isDragging]);

  const invalidServices =
    userData.services
      ?.filter((service) => {
        const svcMeta = status.settings.services[service.id];
        if (!svcMeta || svcMeta.disabled) return false;
        return (
          service.enabled &&
          svcMeta.credentials.some(
            (cred) => !service.credentials?.[cred.id] && cred.required
          )
        );
      })
      .map((service) => status.settings.services[service.id]?.name) ?? [];

  const allServiceIds = userData.services?.map((s) => s.id) || [];

  const isFiltering = searchQuery.trim() !== '' || categoryFilter !== 'all';

  const filteredServices = (userData.services ?? []).filter((service) => {
    const svcMeta = status.settings.services[service.id];
    if (!svcMeta) return false;
    if (
      categoryFilter !== 'all' &&
      !svcMeta.capabilities.includes(categoryFilter)
    ) {
      return false;
    }
    if (searchQuery.trim()) {
      const q = searchQuery.toLowerCase();
      const name = (svcMeta.name ?? '').toLowerCase();
      const shortName = (svcMeta.shortName ?? '').toLowerCase();
      if (!name.includes(q) && !shortName.includes(q)) return false;
    }
    return true;
  });

  return (
    <>
      {invalidServices.length > 0 && (
        <Alert
          intent="alert"
          title="Missing Credentials"
          description={
            <>
              The following services are missing credentials:
              <div className="flex flex-col gap-1 mt-2">
                {invalidServices.map((service) => (
                  <div key={service} className="flex items-center">
                    <div className="w-1.5 h-1.5 rounded-full bg-current mr-2" />
                    {service}
                  </div>
                ))}
              </div>
            </>
          }
        />
      )}

      {/* Filter bar */}
      <div className="flex flex-col sm:flex-row gap-2 items-start sm:items-center">
        <TextInput
          className="flex-1 w-full sm:w-auto"
          placeholder="Search services..."
          leftIcon={<FiSearch className="w-4 h-4 text-[--muted]" />}
          value={searchQuery}
          onValueChange={setSearchQuery}
        />
        <div className="flex gap-1.5 shrink-0">
          {[{ id: 'all' as const, label: 'All' }, ...SERVICE_GROUPS].map(
            ({ id, label }) => (
              <button
                key={id}
                type="button"
                onClick={() => setCategoryFilter(id)}
                className={cn(
                  'px-3 py-1.5 rounded-full text-xs font-medium border transition-colors',
                  categoryFilter !== id
                    ? 'border-[--border] text-[--muted] hover:bg-[--subtle]'
                    : id === 'all'
                      ? 'bg-[--subtle-highlight] text-[--foreground] border-[--border]'
                      : CAPABILITY_FILTER[id]
                )}
              >
                {label}
              </button>
            )
          )}
        </div>
      </div>

      {isFiltering ? (
        <p className="text-sm text-[--muted]">
          Showing {filteredServices.length} of {userData.services?.length ?? 0}{' '}
          services.{' '}
          <button
            type="button"
            className="underline hover:text-[--foreground] transition-colors"
            onClick={() => {
              setSearchQuery('');
              setCategoryFilter('all');
            }}
          >
            Clear filters
          </button>{' '}
          to reorder.
        </p>
      ) : (
        <p className="text-sm text-[--muted]">
          Drag to reorder by priority. Enable a service and click{' '}
          <strong>Configure</strong> to enter credentials.
        </p>
      )}

      {isFiltering ? (
        <ul className="space-y-2">
          {filteredServices.length === 0 ? (
            <li>
              <div className="flex flex-col items-center justify-center py-12">
                <span className="text-lg text-[--muted] font-semibold text-center">
                  No services match your search.
                </span>
              </div>
            </li>
          ) : (
            filteredServices.map((service) => {
              const svcMeta = status.settings.services[service.id] as
                StatusResponse['settings']['services'][ServiceId] | undefined;
              if (!svcMeta) return null;
              return (
                <PlainServiceItem
                  key={service.id}
                  service={service}
                  meta={svcMeta}
                  onEdit={() => handleServiceClick(service.id)}
                  onToggleEnabled={(v: boolean) => {
                    setUserData((prev) => ({
                      ...prev,
                      services: (prev.services ?? []).map((s) =>
                        s.id === service.id ? { ...s, enabled: v } : s
                      ),
                    }));
                  }}
                />
              );
            })
          )}
        </ul>
      ) : (
        <DndContext
          modifiers={[restrictToVerticalAxis]}
          onDragEnd={handleDragEnd}
          onDragStart={handleDragStart}
          sensors={sensors}
        >
          <SortableContext
            items={allServiceIds}
            strategy={verticalListSortingStrategy}
          >
            <ul className="space-y-2">
              {(userData.services?.length ?? 0) === 0 ? (
                <li>
                  <div className="flex flex-col items-center justify-center py-12">
                    <span className="text-lg text-[--muted] font-semibold text-center">
                      No services found.
                    </span>
                  </div>
                </li>
              ) : (
                userData.services?.map((service) => {
                  const svcMeta = status.settings.services[service.id] as
                    | StatusResponse['settings']['services'][ServiceId]
                    | undefined;
                  if (!svcMeta) return null;
                  return (
                    <SortableServiceItem
                      key={service.id}
                      service={service}
                      meta={svcMeta}
                      onEdit={() => handleServiceClick(service.id)}
                      onToggleEnabled={(v: boolean) => {
                        setUserData((prev) => ({
                          ...prev,
                          services: (prev.services ?? []).map((s) =>
                            s.id === service.id ? { ...s, enabled: v } : s
                          ),
                        }));
                      }}
                    />
                  );
                })
              )}
            </ul>
          </SortableContext>
        </DndContext>
      )}

      <ServiceModal
        open={modalOpen}
        onOpenChange={setModalOpen}
        serviceId={modalService}
        values={modalValues}
        capabilities={modalCapabilities}
        onSubmit={handleModalSubmit}
        onClose={handleModalClose}
      />
    </>
  );
}

type ServiceItemProps = {
  service: ConfiguredService;
  meta: Exclude<StatusResponse['settings']['services'][ServiceId], undefined>;
  onEdit: () => void;
  onToggleEnabled: (v: boolean) => void;
  dragHandleProps?: { attributes: any; listeners: any } | null;
};

function ServiceItemRow({
  service,
  meta,
  onEdit,
  onToggleEnabled,
  dragHandleProps,
}: ServiceItemProps) {
  const credentialsForced = meta.credentials.every((cred) => cred.forced);
  const unavailable = !!meta.disabled;
  const disableEdit =
    unavailable || (credentialsForced && meta.capabilities.length < 2);

  return (
    <div className="px-3 py-2.5 bg-[var(--background)] rounded-[--radius-md] border flex gap-3 items-center relative">
      {dragHandleProps ? (
        <div
          className="rounded-full w-6 h-auto self-stretch flex-shrink-0 bg-[--muted] md:bg-[--subtle] md:hover:bg-[--subtle-highlight] cursor-move"
          {...dragHandleProps.attributes}
          {...dragHandleProps.listeners}
        />
      ) : (
        <div className="w-6 flex-shrink-0" />
      )}
      <ServiceLogo serviceId={service.id} shortName={meta.shortName} />
      <div className="flex-1 flex flex-col justify-center min-w-0">
        <div className="flex items-center gap-2 flex-wrap">
          <span className="font-semibold text-sm truncate">
            {meta?.name || service.id}
          </span>
          {SERVICE_GROUPS.filter(({ id }) =>
            meta.capabilities.includes(id)
          ).map(({ id, label }) => {
            const turnedOff = service.capabilities?.[id] === false;
            return (
              <span
                key={id}
                title={turnedOff ? `${label} turned off` : undefined}
                className={cn(
                  'text-xs px-1.5 py-0.5 rounded-full font-medium shrink-0',
                  turnedOff
                    ? 'bg-[--subtle] text-[--muted] line-through'
                    : CAPABILITY_BADGE[id]
                )}
              >
                {label}
              </span>
            );
          })}
        </div>
        <span
          className={cn(
            'text-xs text-[--muted] font-normal',
            unavailable ? 'line-clamp-2' : 'line-clamp-1'
          )}
        >
          <MarkdownLite>{meta.disabled ?? meta.signUpText}</MarkdownLite>
        </span>
      </div>
      <div className="flex items-center gap-2 shrink-0">
        <Switch
          value={!unavailable && !!service.enabled}
          onValueChange={onToggleEnabled}
          disabled={credentialsForced || unavailable}
        />
        <IconButton
          intent="gray-outline"
          size="sm"
          onClick={onEdit}
          disabled={disableEdit}
          icon={<FiSettings />}
        />
      </div>
    </div>
  );
}

function PlainServiceItem({
  service,
  meta,
  onEdit,
  onToggleEnabled,
}: Omit<ServiceItemProps, 'dragHandleProps'>) {
  return (
    <li>
      <ServiceItemRow
        service={service}
        meta={meta}
        onEdit={onEdit}
        onToggleEnabled={onToggleEnabled}
        dragHandleProps={null}
      />
    </li>
  );
}

function SortableServiceItem({
  service,
  meta,
  onEdit,
  onToggleEnabled,
}: Omit<ServiceItemProps, 'dragHandleProps'>) {
  const {
    attributes,
    listeners,
    setNodeRef,
    transform,
    transition,
    isDragging,
  } = useSortable({ id: service.id });
  const style = {
    transform: CSS.Transform.toString(transform),
    transition,
    opacity: isDragging ? 0.5 : 1,
  };

  return (
    <li ref={setNodeRef} style={style}>
      <ServiceItemRow
        service={service}
        meta={meta}
        onEdit={onEdit}
        onToggleEnabled={onToggleEnabled}
        dragHandleProps={{ attributes, listeners }}
      />
    </li>
  );
}

function summarise(test: QbittorrentTest): EndpointTestResult {
  if (!test.ok) {
    return { ok: false, title: "Couldn't connect", description: test.error };
  }
  const n = test.torrents;
  return {
    ok: true,
    title: `Connected to qBittorrent ${test.version}`,
    description: `It holds ${n} torrent${n === 1 ? '' : 's'} added from here.`,
  };
}

function QbittorrentTestButton({
  values,
  onResult,
}: {
  values: Record<string, any>;
  onResult: (result: EndpointTestResult | null) => void;
}) {
  const [testing, setTesting] = useState(false);

  const test = async () => {
    setTesting(true);
    onResult(null);
    try {
      const result = await api<QbittorrentTest>(
        'POST /debrid/qbittorrent/test',
        {
          body: {
            url: values.url,
            username: values.username,
            password: values.password ?? '',
          },
        }
      );
      onResult(summarise(result));
    } catch (err) {
      onResult(
        summarise({
          ok: false,
          error: err instanceof Error ? err.message : String(err),
        })
      );
    } finally {
      setTesting(false);
    }
  };

  return (
    <Tooltip
      trigger={
        <IconButton
          type="button"
          intent="gray-subtle"
          icon={<BiTestTube />}
          onClick={test}
          loading={testing}
          disabled={!values.url || !values.username || testing}
          aria-label="Test connection"
          className="shrink-0"
        />
      }
    >
      Test connection
    </Tooltip>
  );
}

function ServiceModal({
  open,
  onOpenChange,
  serviceId,
  values,
  capabilities,
  onSubmit,
  onClose,
}: {
  open: boolean;
  onOpenChange: (v: boolean) => void;
  serviceId: ServiceId | null;
  values: Record<string, any>;
  capabilities: CapabilityToggles | undefined;
  onSubmit: (
    v: Record<string, any>,
    capabilities: CapabilityToggles | undefined
  ) => void;
  onClose: () => void;
}) {
  const { status } = useStatus();
  const [localValues, setLocalValues] = useState<Record<string, any>>({});
  const [localCapabilities, setLocalCapabilities] = useState<CapabilityToggles>(
    {}
  );
  const [testResult, setTestResult] = useState<EndpointTestResult | null>(null);

  useEffect(() => {
    if (open) {
      setLocalValues(values);
      setLocalCapabilities(capabilities ?? {});
      setTestResult(null);
    }
  }, [open, values, capabilities]);

  if (!status || !serviceId) return null;
  const meta = status.settings.services[serviceId]!;
  const credentials = meta.credentials || [];
  const choices = SERVICE_GROUPS.filter(({ id }) =>
    meta.capabilities.includes(id)
  );
  const onCount = choices.filter(
    ({ id }) => localCapabilities[id] !== false
  ).length;

  const setCapability = (capability: ServiceCapability, on: boolean) =>
    setLocalCapabilities((prev) => {
      const next = { ...prev };
      if (on) delete next[capability];
      else next[capability] = false;
      return next;
    });

  return (
    <Modal
      open={open}
      onOpenChange={onOpenChange}
      title={`Configure ${meta.name}`}
    >
      <form
        className="space-y-4"
        onSubmit={(e) => {
          e.preventDefault();
          onSubmit(
            localValues,
            Object.keys(localCapabilities).length > 0
              ? localCapabilities
              : undefined
          );
        }}
      >
        {credentials.map((opt) => {
          const tested = serviceId === 'qbittorrent' && opt.id === 'url';
          const field = (
            <TemplateOption
              option={{
                ...opt,
                required: false,
                description: tested ? '' : opt.description,
              }}
              value={opt.forced || opt.default || localValues[opt.id]}
              onChange={(v) => {
                setTestResult(null);
                setLocalValues((prev) => ({
                  ...prev,
                  [opt.id]: v || undefined,
                }));
              }}
            />
          );
          if (tested) {
            return (
              <div key={opt.id}>
                <div className="flex items-end gap-2">
                  <div className="flex-1 min-w-0">{field}</div>
                  <QbittorrentTestButton
                    values={localValues}
                    onResult={setTestResult}
                  />
                </div>
                {opt.description && (
                  <div className="text-xs text-[--muted] mt-1">
                    <MarkdownLite>{opt.description}</MarkdownLite>
                  </div>
                )}
              </div>
            );
          }
          return (
            <div key={opt.id} className="space-y-2">
              {field}
              {serviceId === 'qbittorrent' &&
                opt.id === 'password' &&
                testResult && <EndpointTestSummary result={testResult} />}
            </div>
          );
        })}
        {choices.length > 1 && (
          <section className="space-y-1.5">
            <h3 className="text-xs font-medium text-[--muted]">Use for</h3>
            <ul className="divide-y divide-gray-800 overflow-hidden rounded-md border border-gray-800">
              {choices.map(({ id, label }) => {
                const on = localCapabilities[id] !== false;
                return (
                  <li
                    key={id}
                    className="flex items-center justify-between gap-3 px-3 py-2.5"
                  >
                    <span className="text-sm">{label}</span>
                    <Switch
                      aria-label={label}
                      value={on}
                      disabled={on && onCount === 1}
                      onValueChange={(v) => setCapability(id, v)}
                    />
                  </li>
                );
              })}
            </ul>
          </section>
        )}
        <div className="flex gap-2">
          <Button
            type="button"
            className="w-full"
            intent="primary-outline"
            onClick={onClose}
          >
            Cancel
          </Button>
          <Button type="submit" className="w-full">
            Save
          </Button>
        </div>
      </form>
    </Modal>
  );
}
