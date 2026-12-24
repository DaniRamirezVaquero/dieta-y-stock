import { createBrowserRouter, Navigate, type RouteObject } from 'react-router'
import { RequireAuth, RequireHousehold } from '@/auth/guards'
import { AppLayout } from '@/layouts/AppLayout'
import { ConfirmMealPage } from '@/pages/today/ConfirmMealPage'
import { ExtraMealPage } from '@/pages/today/ExtraMealPage'
import { CookingCardPage } from '@/pages/today/CookingCardPage'
import { DietChoicesPage } from '@/pages/diets/DietChoicesPage'
import { DietDetailPage } from '@/pages/diets/DietDetailPage'
import { DietsPage } from '@/pages/diets/DietsPage'
import { ImportDietPage } from '@/pages/diets/ImportDietPage'
import { DishDetailPage } from '@/pages/catalog/DishDetailPage'
import { DishesPage } from '@/pages/catalog/DishesPage'
import { DishFormPage } from '@/pages/catalog/DishFormPage'
import { FoodFormPage } from '@/pages/catalog/FoodFormPage'
import { FoodsPage } from '@/pages/catalog/FoodsPage'
import { OwnOptionEditPage } from '@/pages/ownOptions/OwnOptionEditPage'
import { OwnOptionsPage } from '@/pages/ownOptions/OwnOptionsPage'
import { MorePage } from '@/pages/MorePage'
import { HealthPage } from '@/pages/HealthPage'
import { NotificationsPage } from '@/pages/NotificationsPage'
import { PendingPage } from '@/pages/PendingPage'
import { ResolveRangePage } from '@/pages/ResolveRangePage'
import { ShoppingPage } from '@/pages/shopping/ShoppingPage'
import { StoreShoppingPage } from '@/pages/shopping/StoreShoppingPage'
import { PlanPage } from '@/pages/plan/PlanPage'
import { PrintPlanPage } from '@/pages/plan/PrintPlanPage'
import { WeekToolsPage } from '@/pages/plan/WeekToolsPage'
import { ProfilePage } from '@/pages/ProfilePage'
import { ProgressPage } from '@/pages/ProgressPage'
import { BalancePage } from '@/pages/progress/BalancePage'
import { MeasureDetailPage } from '@/pages/progress/MeasureDetailPage'
import { PhotosPage } from '@/pages/progress/PhotosPage'
import { ReviewPage } from '@/pages/progress/ReviewPage'
import { AddStockPage } from '@/pages/stock/AddStockPage'
import { ReaderInvitePage } from '@/pages/reader/ReaderInvitePage'
import { ReaderPage } from '@/pages/reader/ReaderPage'
import { ReceiptPage } from '@/pages/stock/ReceiptPage'
import { ReviewStockPage } from '@/pages/stock/ReviewStockPage'
import { StockFoodPage } from '@/pages/stock/StockFoodPage'
import { StockItemPage } from '@/pages/stock/StockItemPage'
import { StockPage } from '@/pages/stock/StockPage'
import { SignInPage } from '@/pages/SignInPage'
import { SignUpPage } from '@/pages/SignUpPage'
import { TodayPage } from '@/pages/TodayPage'
import { WelcomePage } from '@/pages/WelcomePage'
import { ROUTES } from './paths'

export const routes: RouteObject[] = [
  { path: ROUTES.signIn, element: <SignInPage /> },
  { path: ROUTES.signUp, element: <SignUpPage /> },
  { path: ROUTES.readerInvite, element: <ReaderInvitePage /> },
  {
    element: <RequireAuth />,
    children: [
      { path: ROUTES.welcome, element: <WelcomePage /> },
      { path: ROUTES.reader, element: <ReaderPage /> },
      {
        element: <RequireHousehold />,
        children: [
          {
            element: <AppLayout />,
            children: [
              { index: true, element: <TodayPage /> },
              {
                path: 'plan',
                element: <PlanPage />,
              },
              { path: 'plan/imprimir', element: <PrintPlanPage /> },
              { path: 'plan/semana', element: <WeekToolsPage /> },
              { path: 'stock', element: <StockPage /> },
              { path: 'stock/nuevo', element: <AddStockPage /> },
              // Antes de stock/:itemId: si no, «ticket» se tomaría por un id.
              { path: 'stock/ticket', element: <ReceiptPage /> },
              { path: 'stock/revisar', element: <ReviewStockPage /> },
              { path: 'stock/alimento/:foodId', element: <StockFoodPage /> },
              { path: 'stock/:itemId', element: <StockItemPage /> },
              { path: 'pendientes', element: <PendingPage /> },
              { path: 'pendientes/varios-dias', element: <ResolveRangePage /> },
              { path: 'compra', element: <ShoppingPage /> },
              { path: 'compra/guardar', element: <StoreShoppingPage /> },
              { path: 'ficha/:date/:meal', element: <CookingCardPage /> },
              { path: 'comida/:date/:meal', element: <ConfirmMealPage /> },
              { path: 'comida-puntual', element: <ExtraMealPage /> },
              { path: 'mas', element: <MorePage /> },
              { path: 'mas/avisos', element: <NotificationsPage /> },
              { path: 'mas/salud', element: <HealthPage /> },
              { path: 'mas/perfil/:userId', element: <ProfilePage /> },
              { path: 'mas/progreso', element: <ProgressPage /> },
              // Antes de :metric: «revision», «fotos» y «como-ha-ido» no son medidas.
              { path: 'mas/progreso/como-ha-ido', element: <BalancePage /> },
              { path: 'mas/progreso/revision', element: <ReviewPage /> },
              { path: 'mas/progreso/fotos', element: <PhotosPage /> },
              { path: 'mas/progreso/:metric', element: <MeasureDetailPage /> },
              // Sin RequireAdmin: el catálogo es compartido y lo edita cualquier miembro.
              { path: 'mas/alimentos', element: <FoodsPage /> },
              { path: 'mas/alimentos/nuevo', element: <FoodFormPage /> },
              { path: 'mas/alimentos/:foodId', element: <FoodFormPage /> },
              { path: 'mas/dietas', element: <DietsPage /> },
              { path: 'mas/dietas/importar', element: <ImportDietPage /> },
              { path: 'mas/dietas/:dietId', element: <DietDetailPage /> },
              { path: 'mas/dietas/:dietId/opciones', element: <DietChoicesPage /> },
              { path: 'mas/opciones-propias', element: <OwnOptionsPage /> },
              { path: 'mas/opciones-propias/nueva', element: <OwnOptionEditPage /> },
              { path: 'mas/opciones-propias/:ownId', element: <OwnOptionEditPage /> },
              { path: 'mas/platos', element: <DishesPage /> },
              { path: 'mas/platos/nuevo', element: <DishFormPage /> },
              { path: 'mas/platos/:dishId', element: <DishDetailPage /> },
              { path: 'mas/platos/:dishId/editar', element: <DishFormPage /> },
            ],
          },
        ],
      },
    ],
  },
  { path: '*', element: <Navigate to={ROUTES.today} replace /> },
]

export const router = createBrowserRouter(routes)
