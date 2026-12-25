"use client";

import { useMemo, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { getCoreRowModel, useReactTable, type ColumnDef } from "@tanstack/react-table";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { DropdownMenu, DropdownMenuTrigger, DropdownMenuContent, DropdownMenuItem } from "@/components/ui/dropdown-menu";
import { ConfirmDialog } from "@/components/confirm-dialog";
import { flexRender, type Table } from "@tanstack/react-table";
import { useMediaQuery } from "@/hooks/use-media-query";
import { DataTablePagination } from "@/components/data-table/data-table-pagination";
import { DataTable as DesktopTable } from "@/components/data-table/data-table";
import { DataTableViewOptions } from "@/components/data-table/data-table-view-options";
import { DataTableColumnHeader } from "@/components/data-table/data-table-column-header";
import { toast } from "@/lib/toast";
import { EditExpenseModal } from "../expenses/_components/edit-expense-modal";
import { EditIncomeModal } from "../income/_components/edit-income-modal";
import { ExpenseRowActions } from "../expenses/_components/expense-row-actions";
import { IncomeRowActions } from "../income/_components/income-row-actions";
import type { CategoryStat } from "@/lib/actions/categories";
import type { IncomeCategoryOption } from "@/lib/actions/income";
import type { LedgerRow } from "@/lib/transaction-ledger";
import { transactionLink, type TransactionParams } from "./legacy-link";
import { deleteSelectedTransactions } from "./delete-selected";

type Categories = {categories: CategoryStat[]; incomeCategories: IncomeCategoryOption[]};
type Type = LedgerRow["type"];

export function AddTransaction({categories,incomeCategories,initialType}: Categories & {initialType?:string}) {
  const [adding,setAdding] = useState<Type|null>(initialType === "expense" || initialType === "income" ? initialType : null);
  const close = () => {
    setAdding(null);
    const url = new URL(window.location.href);
    if (url.searchParams.has("add")) {
      url.searchParams.delete("add");
      window.history.replaceState(null, "", url);
    }
  };
  return <>
    <DropdownMenu>
      <DropdownMenuTrigger asChild><Button>Add transaction</Button></DropdownMenuTrigger>
      <DropdownMenuContent align="end">
        <DropdownMenuItem onSelect={() => setAdding("expense")}>Expense</DropdownMenuItem>
        <DropdownMenuItem onSelect={() => setAdding("income")}>Income</DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
    <EditExpenseModal categories={categories} open={adding==="expense"} onOpenChange={open=>{if(!open)close()}}/>
    <EditIncomeModal categories={incomeCategories} open={adding==="income"} onOpenChange={open=>{if(!open)close()}}/>
  </>;
}

interface Props extends Categories {
  rows: LedgerRow[];
  params: TransactionParams;
  page: number;
  perPage: number;
  pages: number;
  timezone: string;
  currency: string;
  locale: string;
  counts: {total:number;moneyIn:number;moneyOut:number};
}

export function LedgerTable({rows,categories,incomeCategories,params,page,perPage,pages,counts,timezone,currency,locale}:Props) {
  const DataTable = useMediaQuery("(max-width: 767px)") ? MobileLedger : DesktopTable;
  const router = useRouter();
  const [busy,start] = useTransition();
  const money = useMemo(()=>new Intl.NumberFormat(locale,{style:"currency",currency,minimumFractionDigits:0}),[currency,locale]);
  const dates = useMemo(()=>new Intl.DateTimeFormat(locale,{year:"numeric",month:"short",day:"numeric",timeZone:timezone}),[locale,timezone]);
  const columns = useMemo<ColumnDef<LedgerRow>[]>(()=>[
    {id:"select",enableHiding:false,enableSorting:false,header:({table})=><Checkbox aria-label="Select all" checked={table.getIsAllPageRowsSelected() || (table.getIsSomePageRowsSelected() && "indeterminate")} onCheckedChange={v=>table.toggleAllPageRowsSelected(!!v)}/>, cell:({row})=><Checkbox aria-label="Select row" checked={row.getIsSelected()} onCheckedChange={v=>row.toggleSelected(!!v)}/>},
    {accessorKey:"date",header:({column})=><DataTableColumnHeader column={column} label="Date"/>,cell:({row})=>dates.format(row.original.date)},
    {accessorKey:"type",enableSorting:false,header:"Type",cell:({row})=>row.original.type==="expense"?"Expense":"Income"},
    {accessorKey:"note",header:({column})=><DataTableColumnHeader column={column} label="Description"/>,cell:({row})=><span className="block max-w-64 truncate" title={row.original.note || row.original.rawText}>{row.original.note || row.original.rawText}</span>},
    {accessorKey:"amount",header:({column})=><DataTableColumnHeader column={column} label="Amount"/>,cell:({row})=><span data-money className="tabular-nums">{row.original.type==="expense"?"−":"+"}{money.format(row.original.amount)}</span>},
    {accessorKey:"categoryName",header:({column})=><DataTableColumnHeader column={column} label="Category"/>,cell:({row})=>row.original.categoryName || "—"},
    {accessorKey:"bucket",header:({column})=><DataTableColumnHeader column={column} label="Bucket"/>,cell:({row})=><span className="capitalize">{row.original.bucket?.toLowerCase() || "—"}</span>},
    {id:"actions",enableSorting:false,enableHiding:false,cell:({row})=>row.original.type==="income"?<IncomeRowActions income={row.original} categories={incomeCategories}/>:<ExpenseRowActions expense={row.original} categories={categories}/>},
  ],[categories,incomeCategories,dates,money]);
  const [field,dir]=(typeof params.sort==="string"?params.sort:"date.desc").split(".");
  const sorting=[{id:field,desc:dir!=="asc"}];
  const pagination = {pageIndex:page-1,pageSize:perPage};
  const table=useReactTable({
    data:rows,columns,getCoreRowModel:getCoreRowModel(),getRowId:r=>r.type+"-"+r.id,
    manualPagination:true,manualSorting:true,pageCount:pages,state:{pagination,sorting},
    onSortingChange:update=>{
      const next=typeof update==="function"?update(sorting):update;
      const sort=next[0] ? next[0].id+"."+(next[0].desc?"desc":"asc") : undefined;
      router.push(transactionLink(params,{sort,page:undefined,add:undefined}));
    },
    onPaginationChange:update=>{
      const next=typeof update==="function"?update(pagination):update;
      router.push(transactionLink(params,{page:String(next.pageIndex+1),perPage:String(next.pageSize),add:undefined}));
    },
  });
  const selected=table.getSelectedRowModel().rows.map(row=>({id:row.original.id,type:row.original.type}));
  return <div className="min-w-0 space-y-2">
    <div className="flex flex-wrap items-center justify-between gap-2">
      <p className="text-sm text-muted-foreground">{counts.total} transactions · In <span data-money>{money.format(counts.moneyIn)}</span> · Out <span data-money>{money.format(counts.moneyOut)}</span></p>
      {DataTable === DesktopTable && <DataTableViewOptions table={table}/>}
    </div>
    <DataTable table={table} actionBar={<ConfirmDialog title={`Delete ${selected.length} selected transactions?`} description="The selected transactions will be removed from your history." trigger={<Button variant="destructive" disabled={busy}>Delete selected</Button>} onConfirm={()=>start(async()=>{
      try {
        if (!(await deleteSelectedTransactions(selected))) throw new Error();
        table.resetRowSelection();
        toast.success("Transactions deleted");
        router.refresh();
      } catch { toast.error("Could not delete selected transactions"); }
    })}/>}/>
  </div>;
}

function MobileLedger({table,actionBar}:{table:Table<LedgerRow>;actionBar:React.ReactNode}) {
  const rows = table.getRowModel().rows;
  return <div className="flex min-w-0 flex-col gap-2">
    <div className="flex flex-wrap items-center justify-between gap-2">
      <label className="flex min-h-11 items-center gap-2 text-sm">
        <Checkbox checked={table.getIsAllPageRowsSelected() || (table.getIsSomePageRowsSelected() && "indeterminate")} onCheckedChange={v=>table.toggleAllPageRowsSelected(!!v)}/>
        Select page
      </label>
      <DropdownMenu>
        <DropdownMenuTrigger asChild><Button variant="outline">Sort by</Button></DropdownMenuTrigger>
        <DropdownMenuContent align="end">
          {(["date","amount","note","categoryName","bucket"] as const).map((field,i) =>
            <DropdownMenuItem key={field} onSelect={()=>table.getColumn(field)?.toggleSorting()}>
              {["Date","Amount","Description","Category","Bucket"][i]}
              {table.getColumn(field)?.getIsSorted() === "desc" ? " ↓" : table.getColumn(field)?.getIsSorted() ? " ↑" : ""}
            </DropdownMenuItem>
          )}
        </DropdownMenuContent>
      </DropdownMenu>
    </div>
    {table.getSelectedRowModel().rows.length > 0 && actionBar}
    <ul aria-label="Transactions" className="divide-y rounded-md border">
      {!rows.length && <li className="p-4 text-sm text-muted-foreground">No results.</li>}
      {rows.map(row => {
        const item = row.original;
        const render = (id:string) => {
          const cell = row.getAllCells().find(c=>c.column.id === id)!;
          return flexRender(cell.column.columnDef.cell,cell.getContext());
        };
        return <li key={row.id} className="flex min-w-0 flex-col gap-1 p-3 text-sm [overflow-wrap:anywhere]">
          <div className="flex flex-wrap items-center justify-between gap-x-2">
            <label className="flex min-h-10 min-w-0 flex-1 items-center gap-2 font-medium">
              {render("select")}<span>{item.note || item.rawText}</span>
            </label>
            <strong className="max-w-full">{render("amount")}</strong>
          </div>
          <p className="text-muted-foreground">{render("type")} · {item.categoryName || "Uncategorised"}{item.bucket && <> · {render("bucket")}</>}</p>
          <div className="flex flex-wrap items-center justify-between">
            <span className="text-muted-foreground">{render("date")}</span>
            <div className="flex items-center">{render("actions")}</div>
          </div>
        </li>;
      })}
    </ul>
    <DataTablePagination table={table}/>
  </div>;
}
