CXX := g++
NVCC := nvcc
CXXFLAGS := -O3 -std=c++17 -fopenmp -Iinclude
NVCCFLAGS := -O3 -std=c++17 -Iinclude

all: cpu

cpu: src/cpu_openmp_engine.cpp
	$(CXX) $(CXXFLAGS) $< -o cpu_openmp_engine

cuda: cuda/evacuation_kernels.cu
	$(NVCC) $(NVCCFLAGS) $< -o cuda_evac_engine

clean:
	rm -f cpu_openmp_engine cuda_evac_engine
