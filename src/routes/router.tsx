import { createBrowserRouter, Navigate, type RouteObject } from 'react-router'
import { RequireAuth, RequireHousehold } from '@/auth/guards'
import { RecoveryGate } from '@/auth/RecoveryGate'
import { AppLayout } from '@/layouts/AppLayout'
import { BackLink } from '@/components/BackLink'
import { PageHeader } from '@/components/PageHeader'
import {
  AddStockSkeleton,
  BalanceSkeleton,
  CookingCardSkeleton,
  DietChoicesSkeleton,
  DietDetailSkeleton,
  DietsSkeleton,
  DishDetailSkeleton,
  DishesSkeleton,
  EditorSkeleton,
  FoodsSkeleton,
  HealthSkeleton,
  ImportDietSkeleton,
  MealFormSkeleton,
  MeasureDetailSkeleton,
  NewPasswordSkeleton,
  NotificationsSkeleton,
  OwnOptionFormSkeleton,
  OwnOptionsSkeleton,
  PendingSkeleton,
  PhotosSkeleton,
  PrintPlanSkeleton,
  ProfileSkeleton,
  ProgressSkeleton,
  ReaderInviteSkeleton,
  ReceiptSkeleton,
  RecoverPasswordSkeleton,
  ReviewSkeleton,
  ReviewStockSkeleton,
  StockFoodSkeleton,
  StockItemSkeleton,
  StoreShoppingSkeleton,
  WeekToolsSkeleton,
} from '@/components/screenSkeletons'
import { FoodExclusionsFallback } from '@/pages/exclusions/FoodExclusionsFallback'
import { MorePage } from '@/pages/MorePage'
import { ShoppingPage } from '@/pages/shopping/ShoppingPage'
import { PlanPage } from '@/pages/plan/PlanPage'
import { StockPage } from '@/pages/stock/StockPage'
import { SignInPage } from '@/pages/SignInPage'
import { SignUpPage } from '@/pages/SignUpPage'
import { TodayPage } from '@/pages/TodayPage'
import { WelcomePage } from '@/pages/WelcomePage'
import { lazyScreen } from './lazyScreen'
import { ROUTES } from './paths'
import { RouteError } from './RouteError'

export const routes: RouteObject[] = [
  {
    // Sin ruta propia: recoge el enlace de «recuperar contraseña» caiga donde caiga.
    element: <RecoveryGate />,
    children: [
      { path: ROUTES.signIn, element: <SignInPage /> },
      { path: ROUTES.signUp, element: <SignUpPage /> },
      { path: ROUTES.recoverPassword, element: lazyScreen('RecoverPasswordPage', () => import('@/pages/RecoverPasswordPage'), <RecoverPasswordSkeleton />) },
      { path: ROUTES.newPassword, element: lazyScreen('NewPasswordPage', () => import('@/pages/NewPasswordPage'), <NewPasswordSkeleton />) },
      { path: ROUTES.readerInvite, element: lazyScreen('ReaderInvitePage', () => import('@/pages/reader/ReaderInvitePage'), <ReaderInviteSkeleton />) },
      {
        element: <RequireAuth />,
        children: [
          { path: ROUTES.welcome, element: <WelcomePage /> },
          { path: ROUTES.reader, element: lazyScreen('ReaderPage', () => import('@/pages/reader/ReaderPage'), <ReaderInviteSkeleton />) },
          {
            element: <RequireHousehold />,
            children: [
              {
                element: <AppLayout />,
                children: [
                  {
                    errorElement: <RouteError />,
                    children: [
                      { index: true, element: <TodayPage /> },
                      {
                        path: 'plan',
                        element: <PlanPage />,
                      },
                      { path: 'plan/imprimir', element: lazyScreen('PrintPlanPage', () => import('@/pages/plan/PrintPlanPage'), <PrintPlanSkeleton />) },
                      { path: 'plan/semana', element: lazyScreen('WeekToolsPage', () => import('@/pages/plan/WeekToolsPage'), <><BackLink to={ROUTES.plan} label="Plan" /><PageHeader title="Semana" /><WeekToolsSkeleton /></>) },
                      { path: 'stock', element: <StockPage /> },
                      { path: 'stock/nuevo', element: lazyScreen('AddStockPage', () => import('@/pages/stock/AddStockPage'), <><BackLink to={ROUTES.stock} label="Stock" /><PageHeader title="Añadir al stock" /><AddStockSkeleton /></>) },
                      // Antes de stock/:itemId: si no, «ticket» se tomaría por un id.
                      { path: 'stock/ticket', element: lazyScreen('ReceiptPage', () => import('@/pages/stock/ReceiptPage'), <><BackLink to={ROUTES.stock} label="Stock" /><PageHeader title="Ticket de Mercadona" /><ReceiptSkeleton /></>) },
                      { path: 'stock/revisar', element: lazyScreen('ReviewStockPage', () => import('@/pages/stock/ReviewStockPage'), <><BackLink to={ROUTES.stock} label="Stock" /><ReviewStockSkeleton /></>) },
                      { path: 'stock/alimento/:foodId', element: lazyScreen('StockFoodPage', () => import('@/pages/stock/StockFoodPage'), <><BackLink to={ROUTES.stock} label="Stock" /><StockFoodSkeleton /></>) },
                      { path: 'stock/:itemId', element: lazyScreen('StockItemPage', () => import('@/pages/stock/StockItemPage'), <><BackLink to={ROUTES.stock} label="Stock" /><StockItemSkeleton /></>) },
                      { path: 'pendientes', element: lazyScreen('PendingPage', () => import('@/pages/PendingPage'), <><BackLink to={ROUTES.today} label="Hoy" /><PageHeader title="Pendientes" /><PendingSkeleton /></>) },
                      { path: 'pendientes/varios-dias', element: lazyScreen('ResolveRangePage', () => import('@/pages/ResolveRangePage'), <PendingSkeleton />) },
                      { path: 'compra', element: <ShoppingPage /> },
                      { path: 'compra/guardar', element: lazyScreen('StoreShoppingPage', () => import('@/pages/shopping/StoreShoppingPage'), <><BackLink to={ROUTES.shopping} label="Compra" /><PageHeader title="Dónde guardar" subtitle="Lo que has comprado hoy" /><StoreShoppingSkeleton /></>) },
                      { path: 'ficha/:date/:meal', element: lazyScreen('CookingCardPage', () => import('@/pages/today/CookingCardPage'), <><BackLink to={ROUTES.today} label="Hoy" /><CookingCardSkeleton /></>) },
                      { path: 'comida/:date/:meal', element: lazyScreen('ConfirmMealPage', () => import('@/pages/today/ConfirmMealPage'), <><BackLink to={ROUTES.today} label="Hoy" /><MealFormSkeleton /></>) },
                      { path: 'comida-puntual', element: lazyScreen('ExtraMealPage', () => import('@/pages/today/ExtraMealPage'), <><BackLink to={ROUTES.today} label="Hoy" /><MealFormSkeleton /></>) },
                      { path: 'mas', element: <MorePage /> },
                      { path: 'mas/avisos', element: lazyScreen('NotificationsPage', () => import('@/pages/NotificationsPage'), <><BackLink to={ROUTES.more} label="Más" /><PageHeader title="Avisos" subtitle="Qué te avisa el móvil y cuándo." /><NotificationsSkeleton /></>) },
                      { path: 'mas/salud', element: lazyScreen('HealthPage', () => import('@/pages/HealthPage'), <><BackLink to={ROUTES.more} label="Más" /><PageHeader title="Salud" subtitle="Peso, grasa y actividad desde tu móvil." /><HealthSkeleton /></>) },
                      { path: 'mas/perfil/:userId', element: lazyScreen('ProfilePage', () => import('@/pages/ProfilePage'), <ProfileSkeleton />) },
                      { path: 'mas/perfil/:userId/no-como', element: lazyScreen('FoodExclusionsPage', () => import('@/pages/exclusions/FoodExclusionsPage'), <FoodExclusionsFallback />) },
                      { path: 'mas/progreso', element: lazyScreen('ProgressPage', () => import('@/pages/ProgressPage'), <><BackLink to={ROUTES.more} label="Más" /><PageHeader title="Progreso" /><ProgressSkeleton /></>) },
                      // Antes de :metric: «revision», «fotos» y «como-ha-ido» no son medidas.
                      { path: 'mas/progreso/como-ha-ido', element: lazyScreen('BalancePage', () => import('@/pages/progress/BalancePage'), <><PageHeader title="Cómo ha ido" /><BalanceSkeleton /></>) },
                      { path: 'mas/progreso/revision', element: lazyScreen('ReviewPage', () => import('@/pages/progress/ReviewPage'), <ReviewSkeleton />) },
                      { path: 'mas/progreso/fotos', element: lazyScreen('PhotosPage', () => import('@/pages/progress/PhotosPage'), <><BackLink to={ROUTES.more} label="Progreso" /><PageHeader title="Fotos" subtitle="Solo las ves tú, y tu nutricionista si le das acceso" /><PhotosSkeleton /></>) },
                      { path: 'mas/progreso/:metric', element: lazyScreen('MeasureDetailPage', () => import('@/pages/progress/MeasureDetailPage'), <MeasureDetailSkeleton />) },
                      // Sin RequireAdmin: el catálogo es compartido y lo edita cualquier miembro.
                      { path: 'mas/alimentos', element: lazyScreen('FoodsPage', () => import('@/pages/catalog/FoodsPage'), <><BackLink to={ROUTES.more} label="Más" /><PageHeader title="Alimentos" /><FoodsSkeleton /></>, { cached: true }) },
                      { path: 'mas/alimentos/nuevo', element: lazyScreen('FoodFormPage', () => import('@/pages/catalog/FoodFormPage'), <EditorSkeleton />) },
                      { path: 'mas/alimentos/:foodId', element: lazyScreen('FoodFormPage', () => import('@/pages/catalog/FoodFormPage'), <EditorSkeleton />) },
                      { path: 'mas/dietas', element: lazyScreen('DietsPage', () => import('@/pages/diets/DietsPage'), <><BackLink to={ROUTES.more} label="Más" /><PageHeader title="Dietas" /><DietsSkeleton /></>, { cached: true }) },
                      { path: 'mas/dietas/importar', element: lazyScreen('ImportDietPage', () => import('@/pages/diets/ImportDietPage'), <><BackLink to={ROUTES.diets} label="Dietas" /><PageHeader title="Importar dieta" subtitle="Sube el PDF, el Word o el JSON." /><ImportDietSkeleton /></>) },
                      { path: 'mas/dietas/:dietId', element: lazyScreen('DietDetailPage', () => import('@/pages/diets/DietDetailPage'), <><BackLink to={ROUTES.diets} label="Dietas" /><DietDetailSkeleton /></>) },
                      { path: 'mas/dietas/:dietId/opciones', element: lazyScreen('DietChoicesPage', () => import('@/pages/diets/DietChoicesPage'), <><BackLink to={ROUTES.diets} label="Dietas" /><DietChoicesSkeleton /></>) },
                      { path: 'mas/opciones-propias', element: lazyScreen('OwnOptionsPage', () => import('@/pages/ownOptions/OwnOptionsPage'), <><BackLink to={ROUTES.more} label="Más" /><PageHeader title="Opciones propias" /><OwnOptionsSkeleton /></>) },
                      { path: 'mas/opciones-propias/nueva', element: lazyScreen('OwnOptionEditPage', () => import('@/pages/ownOptions/OwnOptionEditPage'), <OwnOptionFormSkeleton />) },
                      { path: 'mas/opciones-propias/:ownId', element: lazyScreen('OwnOptionEditPage', () => import('@/pages/ownOptions/OwnOptionEditPage'), <OwnOptionFormSkeleton />) },
                      { path: 'mas/platos', element: lazyScreen('DishesPage', () => import('@/pages/catalog/DishesPage'), <><BackLink to={ROUTES.more} label="Más" /><PageHeader title="Platos" /><DishesSkeleton /></>, { cached: true }) },
                      { path: 'mas/platos/nuevo', element: lazyScreen('DishFormPage', () => import('@/pages/catalog/DishFormPage'), <EditorSkeleton />) },
                      { path: 'mas/platos/:dishId', element: lazyScreen('DishDetailPage', () => import('@/pages/catalog/DishDetailPage'), <DishDetailSkeleton />) },
                      { path: 'mas/platos/:dishId/editar', element: lazyScreen('DishFormPage', () => import('@/pages/catalog/DishFormPage'), <EditorSkeleton />) },
                    ],
                  },
                ],
              },
            ],
          },
        ],
      },
      { path: '*', element: <Navigate to={ROUTES.today} replace /> },
    ],
  },
]

export const router = createBrowserRouter(routes)
