// @vitest-environment jsdom
import {afterEach,beforeEach,it,expect} from 'vitest';
import {render,screen,fireEvent,cleanup} from '@testing-library/react';
import {WorkbenchFlow} from './workbench-flow';
import {useLabStore,currentDocument} from '@/lib/store';
import {initialDocument,validateImportedDocument} from '@/lib/geometry';
import {MAIN_WORKBENCHES,mainWorkbench} from '@/lib/workbench-navigation';
beforeEach(()=>useLabStore.setState({...initialDocument(),activeTool:'nets',netSource:null}));
afterEach(cleanup);
it('keeps existing categories and build/unfold paths when adding matchsticks',()=>{
  expect(MAIN_WORKBENCHES.map(x=>x.label)).toEqual(['单位方块','立体图形','密铺','火柴棍']);
  const page=render(<WorkbenchFlow/>);fireEvent.click(screen.getByRole('button',{name:'组合立体'}));
  expect(useLabStore.getState().activeTool).toBe('solids');
  useLabStore.getState().addPiece('pyramidFrustum',4);page.rerender(<WorkbenchFlow/>);
  fireEvent.click(screen.getByRole('button',{name:'2 · 展开组合'}));
  const copy=validateImportedDocument(currentDocument());expect(copy.netSource).toBe('solids');expect(copy.selectedPiece).toBe(useLabStore.getState().pieces[0].id);
  useLabStore.getState().replaceDocument(copy);expect(useLabStore.getState().netSource).toBe('solids');
  fireEvent.click(screen.getByRole('button',{name:'1 · 拼搭组合'}));expect(useLabStore.getState().pieces).toHaveLength(1);
  expect(mainWorkbench('nets','cubes')).toBe('cubes');expect(mainWorkbench('soma',null)).toBe('cubes');
});
