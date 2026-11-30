import { useState, useEffect } from 'react';
import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { apiClient } from '../services/api';
import { formatDate, formatDateISO, formatDateAR, exportToCSV } from '../utils/helpers';
import Card from '../components/Card';
import Loading from '../components/Loading';
import Pagination, { PAGE_SIZE } from '../components/Pagination';
import { Calendar, Filter, Download, User } from 'lucide-react';

function formatPaceSafe(paceMinPerKm: any) {
  const p = Number(paceMinPerKm);
  if (!isFinite(p) || p <= 0) return '-';

  const totalSeconds = Math.round(p * 60);
  const mm = Math.floor(totalSeconds / 60);
  const ss = totalSeconds % 60;

  return `${mm}:${String(ss).padStart(2, '0')}`;
}

function firstDayOfCurrentMonthISO() {
  const today = new Date();
  const first = new Date(today.getFullYear(), today.getMonth(), 1);
  return formatDateISO(first);
}

export default function Workouts() {
  const today = new Date();

  // ✅ Default: desde 1er día del mes actual hasta hoy
  const [dateRange, setDateRange] = useState({
    from: firstDayOfCurrentMonthISO(),
    to: formatDateISO(today),
  });

  const [categoryFilter, setCategoryFilter] = useState<number | ''>('');
  const [runnerFilter, setRunnerFilter] = useState<number | ''>('');
  const [page, setPage] = useState(1);

  // Volver a la página 1 cuando cambian los filtros
  useEffect(() => setPage(1), [dateRange, categoryFilter, runnerFilter]);

  // Página de 20 entrenamientos, filtrada en el servidor
  const { data, isLoading, isFetching } = useQuery({
    queryKey: ['workout-logs', 'page', dateRange, runnerFilter, categoryFilter, page],
    queryFn: () =>
      apiClient.getWorkoutLogsPage({
        from: dateRange.from,
        to: dateRange.to,
        page,
        pageSize: PAGE_SIZE,
        runnerId: runnerFilter,
        categoryId: categoryFilter,
      }),
    placeholderData: keepPreviousData,
  });
  const filteredWorkouts = data?.items ?? [];
  const total = data?.total ?? 0;

  // Select de runners
  const { data: runners } = useQuery({
    queryKey: ['runners'],
    queryFn: () => apiClient.getRunners(),
  });

  const { data: categories = [] } = useQuery({
    queryKey: ['categories'],
    queryFn: () => apiClient.getCategories(),
  });

  const [exporting, setExporting] = useState(false);

  const handleExport = async () => {
    setExporting(true);
    let all: any[] = [];
    try {
      // El CSV incluye todo el período filtrado, no solo la página visible
      all = await apiClient.getWorkoutLogs({
        from: dateRange.from,
        to: dateRange.to,
        ...(runnerFilter ? { runnerId: String(runnerFilter) } : {}),
        ...(categoryFilter ? { categoryId: String(categoryFilter) } : {}),
      });
    } finally {
      setExporting(false);
    }
    const exportData = all.map((w: any) => {
      // ✅ Nombres reales del DTO
      const durationMin = w.durationMin ?? 0;
      const pace = w.paceMinPerKm ?? (w.distanceKm > 0 ? durationMin / w.distanceKm : 0);

      return {
        Fecha: formatDate(w.date),
        Corredor: w.runnerName,
        Categoría: w.categoryName,
        Tipo: w.type ?? 'Entrenamiento', // tu DTO no trae type → fallback
        'Distancia (km)': w.distanceKm,
        'Duración (min)': durationMin,
        'Ritmo (min/km)': `${formatPaceSafe(pace)}/km`,
        RPE: w.rpe,
        Dolor: w.hadPain ? 'Sí' : 'No',
        Notas: w.notes,
      };
    });

    exportToCSV(exportData, `entrenamientos-${dateRange.from}-a-${dateRange.to}.csv`);
  };

  if (isLoading) return <Loading />;

  return (
    <div className="space-y-6 animate-fadeIn">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-4xl font-bold font-display bg-gradient-to-r from-primary-400 via-accent-500 to-highlight-400 bg-clip-text text-transparent">
            Entrenamientos
          </h1>
          <p className="mt-2 text-slate-400 font-body">Seguimiento de sesiones y rendimiento</p>
        </div>

        <button
          onClick={handleExport}
          className="flex items-center gap-2 px-6 py-3 bg-gradient-to-r from-primary-500 to-accent-500 text-white rounded-xl font-semibold hover:shadow-lg hover:shadow-primary-500/50 transition-all duration-300"
        >
          <Download className="w-5 h-5" />
          {exporting ? 'Exportando…' : 'Exportar CSV'}
        </button>
      </div>

      {/* Filtros */}
      <Card>
        <div className="grid grid-cols-1 md:grid-cols-4 gap-4">
          <div>
            <label className="block text-sm font-medium text-slate-300 mb-2">Desde</label>
            <div className="relative">
              <Calendar className="absolute left-3 top-1/2 transform -translate-y-1/2 text-slate-400 w-5 h-5" />
              <input
                type="date"
                value={dateRange.from}
                onChange={(e) => setDateRange({ ...dateRange, from: e.target.value })}
                className="w-full pl-10 pr-4 py-3 bg-slate-900/50 border border-slate-700 rounded-xl text-white focus:outline-none focus:ring-2 focus:ring-primary-500 focus:border-transparent"
              />
            </div>
          </div>

          <div>
            <label className="block text-sm font-medium text-slate-300 mb-2">Hasta</label>
            <div className="relative">
              <Calendar className="absolute left-3 top-1/2 transform -translate-y-1/2 text-slate-400 w-5 h-5" />
              <input
                type="date"
                value={dateRange.to}
                onChange={(e) => setDateRange({ ...dateRange, to: e.target.value })}
                className="w-full pl-10 pr-4 py-3 bg-slate-900/50 border border-slate-700 rounded-xl text-white focus:outline-none focus:ring-2 focus:ring-primary-500 focus:border-transparent"
              />
            </div>
          </div>

          {/* Runner */}
          <div>
            <label className="block text-sm font-medium text-slate-300 mb-2">Corredor</label>
            <div className="relative">
              <User className="absolute left-3 top-1/2 transform -translate-y-1/2 text-slate-400 w-5 h-5" />
              <select
                value={runnerFilter}
                onChange={(e) => setRunnerFilter(e.target.value ? Number(e.target.value) : '')}
                className="w-full pl-10 pr-4 py-3 bg-slate-900/50 border border-slate-700 rounded-xl text-white focus:outline-none focus:ring-2 focus:ring-primary-500 focus:border-transparent appearance-none cursor-pointer"
              >
                <option value="">Todos</option>
                {(runners ?? []).map((r: any) => (
                  <option key={r.id} value={r.id}>
                    {r.fullName}
                  </option>
                ))}
              </select>
            </div>
          </div>

          {/* Categoría */}
          <div>
            <label className="block text-sm font-medium text-slate-300 mb-2">Categoría</label>
            <div className="relative">
              <Filter className="absolute left-3 top-1/2 transform -translate-y-1/2 text-slate-400 w-5 h-5" />
              <select
                value={categoryFilter}
                onChange={(e) => setCategoryFilter(e.target.value ? Number(e.target.value) : '')}
                className="w-full pl-10 pr-4 py-3 bg-slate-900/50 border border-slate-700 rounded-xl text-white focus:outline-none focus:ring-2 focus:ring-primary-500 focus:border-transparent appearance-none cursor-pointer"
              >
                <option value="">Todas</option>
                {categories.map((cat) => (
                  <option key={cat.id} value={cat.id}>
                    {cat.name}
                  </option>
                ))}
              </select>
            </div>
          </div>
        </div>
      </Card>

      {/* Tabla */}
      <Card gradient>
        <div className="overflow-x-auto">
          <table className="min-w-full divide-y divide-slate-700">
            <thead>
              <tr>
                <th className="px-6 py-4 text-left text-xs font-semibold text-slate-300 uppercase tracking-wider">
                  Fecha
                </th>
                <th className="px-6 py-4 text-left text-xs font-semibold text-slate-300 uppercase tracking-wider">
                  Corredor
                </th>
                <th className="px-6 py-4 text-left text-xs font-semibold text-slate-300 uppercase tracking-wider">
                  Tipo
                </th>
                <th className="px-6 py-4 text-left text-xs font-semibold text-slate-300 uppercase tracking-wider">
                  Distancia
                </th>
                <th className="px-6 py-4 text-left text-xs font-semibold text-slate-300 uppercase tracking-wider">
                  Duración
                </th>
                <th className="px-6 py-4 text-left text-xs font-semibold text-slate-300 uppercase tracking-wider">
                  Ritmo
                </th>
                <th className="px-6 py-4 text-left text-xs font-semibold text-slate-300 uppercase tracking-wider">
                  RPE
                </th>
                <th className="px-6 py-4 text-left text-xs font-semibold text-slate-300 uppercase tracking-wider">
                  Dolor
                </th>
              </tr>
            </thead>

            <tbody className="divide-y divide-slate-700/50">
              {filteredWorkouts.map((workout: any, idx: number) => {
                const durationMin = workout.durationMin ?? 0;
                const paceMinPerKm =
                  workout.paceMinPerKm ?? (workout.distanceKm > 0 ? durationMin / workout.distanceKm : 0);

                return (
                  <tr
                    key={
                      workout.workoutLogId ??
                      workout.workoutLogID ??
                      workout.id ??
                      `${workout.date}-${workout.runnerName}-${idx}`
                    }
                    className="hover:bg-slate-700/30 transition-colors"
                  >
                    <td className="px-6 py-4 whitespace-nowrap text-sm text-primary-400 font-mono font-semibold">
                      {formatDateAR(workout.date)}
                    </td>

                    <td className="px-6 py-4 whitespace-nowrap">
                      <div className="text-sm font-medium text-white">{workout.runnerName}</div>
                      <div className="text-xs text-slate-400">{workout.categoryName}</div>
                    </td>

                    <td className="px-6 py-4 whitespace-nowrap">
                      <span className="px-3 py-1 inline-flex text-xs leading-5 font-semibold rounded-full bg-accent-500/20 text-accent-400 border border-accent-500/30">
                        {workout.type ?? 'Entrenamiento'}
                      </span>
                    </td>

                    <td className="px-6 py-4 whitespace-nowrap text-sm text-white font-mono">
                      {Number(workout.distanceKm ?? 0).toFixed(1)} km
                    </td>

                    <td className="px-6 py-4 whitespace-nowrap text-sm text-white font-mono">
                      {Number(durationMin ?? 0)} min
                    </td>

                    <td className="px-6 py-4 whitespace-nowrap text-sm text-primary-400 font-mono font-semibold">
                      {formatPaceSafe(paceMinPerKm)}/km
                    </td>

                    <td className="px-6 py-4 whitespace-nowrap">
                      <div className="flex items-center gap-1">
                        <div className="w-16 bg-slate-700 rounded-full h-2">
                          <div
                            className="bg-purple-500 h-2 rounded-full"
                            style={{ width: `${(Number(workout.rpe ?? 0) / 5) * 100}%` }}
                          />
                        </div>
                        <span className="text-sm text-slate-300 font-mono">
                          {Number(workout.rpe ?? 0).toFixed(0)}/5
                        </span>
                      </div>
                    </td>

                    <td className="px-6 py-4 whitespace-nowrap">
                      <span className="text-sm text-slate-300 font-mono">
                        {workout.hadPain ? 'Sí' : 'No'}
                      </span>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>

        <div className={isFetching ? 'opacity-60' : ''}>
          <Pagination page={page} total={total} onChange={setPage} noun="entrenamientos" />
        </div>
      </Card>
    </div>
  );
}


